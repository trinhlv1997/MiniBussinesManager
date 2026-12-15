-- Chuyển sản phẩm vỏ hộp (VO-*) và vỏ thùng (VT-*) từ kho hàng hoá sang mục Bao bì (0023).
-- Không có sản phẩm VO-* / VT-* (máy dev, test) thì mọi câu lệnh dưới đây không làm gì.
--
-- 1. Tạo bao bì cùng mã, đơn giá = giá nhập, tồn = tồn hiện tại (đã trừ các lần xuất kèm hàng).
-- 2. Chép lịch sử nhập / xuất của sản phẩm sang lịch sử bao bì (ghi số phiếu cũ).
-- 3. Xoá các phiếu xuất CHỈ gồm vỏ hộp / vỏ thùng (giá bán 0 nhưng giá vốn bị tính vào lợi nhuận).
-- 4. Lập 1 phiếu điều chỉnh đưa tồn kho hàng hoá của các sản phẩm này về 0, rồi chuyển "Ngừng kinh doanh"
--    (sản phẩm đã có phiếu nhập nên không xoá được; lịch sử phiếu nhập giữ nguyên).

-- 1. Bao bì
INSERT INTO packaging_items (code, name, unit, unit_cost, min_stock, quantity, note, search_text, created_by, updated_by)
SELECT
  p.sku,
  p.name,
  p.unit,
  p.cost_price,
  p.min_stock,
  b.quantity,
  'Chuyển từ Sản phẩm (danh mục ' || c.name || ')',
  CASE p.sku
    WHEN 'VO-5' THEN 'vo-5 vo hop bong 5w'
    WHEN 'VO-10' THEN 'vo-10 vo hop bong 10w'
    WHEN 'VO-15' THEN 'vo-15 vo hop bong 15w'
    WHEN 'VO-20' THEN 'vo-20 vo hop bong 20w'
    WHEN 'VO-30' THEN 'vo-30 vo hop bong 30w'
    WHEN 'VO-40' THEN 'vo-40 vo hop bong 40w'
    WHEN 'VO-50' THEN 'vo-50 vo hop bong 50w'
    WHEN 'VO-60' THEN 'vo-60 vo hop bong 60w'
    WHEN 'VT-5' THEN 'vt-5 vo thung bong 5w'
    WHEN 'VT-10' THEN 'vt-10 vo thung bong 10w'
    WHEN 'VT-15' THEN 'vt-15 vo thung bong 15w'
    WHEN 'VT-20' THEN 'vt-20 vo thung bong 20w'
    WHEN 'VT-30' THEN 'vt-30 vo thung bong 30w'
    WHEN 'VT-40' THEN 'vt-40 vo thung bong 40w'
    WHEN 'VT-50' THEN 'vt-50 vo thung bong 50w'
    WHEN 'VT-60' THEN 'vt-60 vo thung bong 60'
    ELSE lower(p.sku || ' ' || p.name)
  END,
  p.created_by,
  p.updated_by
FROM products p
JOIN product_categories c ON c.id = p.category_id
JOIN inventory_balances b ON b.product_id = p.id
WHERE (p.sku LIKE 'VO-%' OR p.sku LIKE 'VT-%')
  AND NOT EXISTS (SELECT 1 FROM packaging_items x WHERE x.code = p.sku);
--> statement-breakpoint

-- 2. Lịch sử: mỗi dòng phiếu đã xác nhận thành một dòng nhập / xuất bao bì, tồn chạy theo thứ tự phiếu.
INSERT INTO packaging_movements (item_id, type, quantity_delta, balance_after, unit_cost, movement_date, note, created_by, created_at)
SELECT
  pk.id,
  CASE t.type WHEN 'import' THEN 'import' WHEN 'export' THEN 'export' ELSE 'adjust' END,
  i.quantity_delta,
  SUM(i.quantity_delta) OVER (PARTITION BY pk.id ORDER BY t.id, i.id ROWS UNBOUNDED PRECEDING),
  CASE WHEN t.type = 'import' THEN i.unit_price END,
  t.transaction_date,
  'Từ phiếu ' || t.code || COALESCE(' · ' || cu.name, ''),
  t.created_by,
  COALESCE(t.confirmed_at, t.created_at)
FROM inventory_transaction_items i
JOIN inventory_transactions t ON t.id = i.transaction_id AND t.status = 'confirmed'
JOIN products p ON p.id = i.product_id
JOIN packaging_items pk ON pk.code = p.sku
LEFT JOIN customers cu ON cu.id = t.customer_id
WHERE (p.sku LIKE 'VO-%' OR p.sku LIKE 'VT-%')
  AND NOT EXISTS (SELECT 1 FROM packaging_movements m WHERE m.item_id = pk.id);
--> statement-breakpoint

-- 3a. Đầu phiếu điều chỉnh (nháp) tạo TRƯỚC khi xoá phiếu xuất, để nhận id mới thay vì dùng lại id của
--     phiếu vừa xoá (nhật ký cũ theo id sẽ hiện nhầm). Người lập: Admin đầu tiên.
INSERT INTO inventory_transactions (code, type, status, transaction_date, reference, reason, note, created_by, updated_by)
SELECT
  'DC-' || printf('%06d', COALESCE((SELECT MAX(id) FROM inventory_transactions), 0) + 1),
  'adjust',
  'draft',
  date('now', '+7 hours'),
  'MIGRATION-0025',
  'Chuyển vỏ hộp / vỏ thùng sang mục Bao bì',
  'Tồn được chuyển sang mục Bao bì cùng mã. Các phiếu xuất chỉ gồm vỏ hộp / vỏ thùng đã được xoá để doanh thu, lợi nhuận tính đúng.',
  (SELECT MIN(id) FROM admin_users WHERE user_role = 'admin'),
  (SELECT MIN(id) FROM admin_users WHERE user_role = 'admin')
WHERE EXISTS (
  SELECT 1 FROM inventory_balances b JOIN products p ON p.id = b.product_id
  WHERE (p.sku LIKE 'VO-%' OR p.sku LIKE 'VT-%') AND b.quantity <> 0
);
--> statement-breakpoint
-- 3. Xoá phiếu xuất chỉ gồm vỏ hộp / vỏ thùng, chưa bị đảo ngược. Phiếu đã xác nhận vốn bị khoá:
--    tạm bỏ hai trigger khoá rồi tạo lại đúng như cũ (0001_inventory_rules).
DROP TRIGGER trg_items_delete_draft_only;
--> statement-breakpoint
DROP TRIGGER trg_tx_locked_delete;
--> statement-breakpoint
DELETE FROM inventory_transaction_items
WHERE transaction_id IN (
  SELECT t.id FROM inventory_transactions t
  WHERE t.type = 'export' AND t.status = 'confirmed'
    AND EXISTS (
      SELECT 1 FROM inventory_transaction_items i JOIN products p ON p.id = i.product_id
      WHERE i.transaction_id = t.id AND (p.sku LIKE 'VO-%' OR p.sku LIKE 'VT-%')
    )
    AND NOT EXISTS (
      SELECT 1 FROM inventory_transaction_items i JOIN products p ON p.id = i.product_id
      WHERE i.transaction_id = t.id AND p.sku NOT LIKE 'VO-%' AND p.sku NOT LIKE 'VT-%'
    )
    AND NOT EXISTS (SELECT 1 FROM inventory_transactions r WHERE r.reversal_of_id = t.id)
);
--> statement-breakpoint
-- Phiếu xuất vừa mất hết dòng ở trên (phiếu xuất luôn có ít nhất một dòng).
DELETE FROM inventory_transactions
WHERE type = 'export' AND status = 'confirmed'
  AND NOT EXISTS (SELECT 1 FROM inventory_transaction_items i WHERE i.transaction_id = inventory_transactions.id)
  AND NOT EXISTS (SELECT 1 FROM inventory_transactions r WHERE r.reversal_of_id = inventory_transactions.id);
--> statement-breakpoint
CREATE TRIGGER trg_items_delete_draft_only
BEFORE DELETE ON inventory_transaction_items
WHEN (SELECT status FROM inventory_transactions WHERE id = OLD.transaction_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'INVENTORY_TRANSACTION_LOCKED');
END;
--> statement-breakpoint
CREATE TRIGGER trg_tx_locked_delete
BEFORE DELETE ON inventory_transactions
WHEN OLD.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'INVENTORY_TRANSACTION_LOCKED');
END;
--> statement-breakpoint
-- Tồn kho hàng hoá khớp lại với sổ sau khi bỏ các dòng xuất (trg_balance_matches_ledger kiểm tra).
UPDATE inventory_balances
SET quantity = (
  SELECT COALESCE(SUM(i.quantity_delta), 0)
  FROM inventory_transaction_items i
  JOIN inventory_transactions t ON t.id = i.transaction_id
  WHERE i.product_id = inventory_balances.product_id AND t.status = 'confirmed'
)
WHERE product_id IN (SELECT id FROM products WHERE sku LIKE 'VO-%' OR sku LIKE 'VT-%');
--> statement-breakpoint

-- 4. Dòng của phiếu điều chỉnh (tạo ở bước 3a): đưa tồn kho hàng hoá về 0, rồi xác nhận.
INSERT INTO inventory_transaction_items (transaction_id, product_id, quantity_delta, unit_price)
SELECT t.id, b.product_id, -b.quantity, NULL
FROM inventory_transactions t
JOIN inventory_balances b ON b.product_id IN (SELECT id FROM products WHERE sku LIKE 'VO-%' OR sku LIKE 'VT-%')
WHERE t.reference = 'MIGRATION-0025' AND t.status = 'draft' AND b.quantity <> 0;
--> statement-breakpoint
UPDATE inventory_transactions
SET status = 'confirmed',
    confirmed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    confirmed_by = created_by
WHERE reference = 'MIGRATION-0025' AND status = 'draft';
--> statement-breakpoint
UPDATE products
SET status = 'discontinued', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE (sku LIKE 'VO-%' OR sku LIKE 'VT-%') AND status <> 'discontinued';
--> statement-breakpoint
-- Không còn tồn nào để điều chỉnh (phiếu nháp không có dòng): bỏ phiếu nháp.
DELETE FROM inventory_transactions WHERE reference = 'MIGRATION-0025' AND status = 'draft';

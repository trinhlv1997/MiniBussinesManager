-- Quản trị viên xoá được phiếu XUẤT đã xác nhận (vd khách từ chối nhận hàng sau khi đã xác nhận xuất kho).
-- Sổ kho vẫn khớp: xoá từng dòng của phiếu đã xác nhận thì trigger cộng lại đúng số lượng vào tồn kho, nên
-- tồn kho luôn bằng tổng các dòng đã xác nhận còn lại (trg_balance_matches_ledger vẫn giữ nguyên).
-- Chỉ phiếu xuất chưa bị đảo ngược; phiếu nhập, điều chỉnh, đảo ngược và phiếu đã huỷ vẫn không xoá được.
-- Quyền "chỉ Quản trị" kiểm tra ở service (shared/permissions.ts canDeleteConfirmedExport).

-- Dòng của phiếu xuất đã xác nhận (chưa đảo ngược) được xoá; dòng phiếu đã khoá khác vẫn bị chặn.
DROP TRIGGER trg_items_delete_draft_only;
--> statement-breakpoint
CREATE TRIGGER trg_items_delete_draft_only
BEFORE DELETE ON inventory_transaction_items
WHEN (SELECT status FROM inventory_transactions WHERE id = OLD.transaction_id) <> 'draft'
  AND NOT EXISTS (
    SELECT 1 FROM inventory_transactions t
    WHERE t.id = OLD.transaction_id AND t.status = 'confirmed' AND t.type = 'export'
      AND NOT EXISTS (SELECT 1 FROM inventory_transactions r WHERE r.reversal_of_id = t.id)
  )
BEGIN
  SELECT RAISE(ABORT, 'INVENTORY_TRANSACTION_LOCKED');
END;
--> statement-breakpoint

-- Xoá một dòng đã xác nhận thì hoàn lại tồn kho (dòng xuất có quantity_delta âm nên trừ đi là cộng vào kho).
-- Chạy SAU khi xoá nên tổng sổ kho đã không còn dòng này, khớp với tồn kho mới.
CREATE TRIGGER trg_items_delete_restores_stock
AFTER DELETE ON inventory_transaction_items
WHEN (SELECT status FROM inventory_transactions WHERE id = OLD.transaction_id) = 'confirmed'
BEGIN
  UPDATE inventory_balances
  SET quantity = quantity - OLD.quantity_delta, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE product_id = OLD.product_id;
END;
--> statement-breakpoint

-- Phiếu xuất đã xác nhận chỉ xoá được khi đã xoá hết dòng trước (để tồn kho được hoàn lại từng dòng).
DROP TRIGGER trg_tx_locked_delete;
--> statement-breakpoint
CREATE TRIGGER trg_tx_locked_delete
BEFORE DELETE ON inventory_transactions
WHEN OLD.status <> 'draft'
  AND NOT (
    OLD.status = 'confirmed' AND OLD.type = 'export'
    AND NOT EXISTS (SELECT 1 FROM inventory_transaction_items WHERE transaction_id = OLD.id)
  )
BEGIN
  SELECT RAISE(ABORT, 'INVENTORY_TRANSACTION_LOCKED');
END;

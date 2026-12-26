-- Nạp chi phí ban đầu (VND/bóng) cho 8 mẫu LED Bulb Trụ vào Bảng giá & Chiết khấu.
-- Chỉ THÊM dòng product_costs theo SKU LM-*; không sửa bảng products (giá niêm yết / NPP / đại lý giữ nguyên).
-- SKU không tồn tại thì bỏ qua; mẫu đã có chi phí thì giữ nguyên (INSERT OR IGNORE), nên chạy lại nhiều lần vẫn an toàn.
-- Chạy sau migration 0032:
--   npx wrangler d1 execute DB --local  --file scripts/seed-pricing.sql
--   npx wrangler d1 execute DB --remote --file scripts/seed-pricing.sql
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 6203, 1600, 160 FROM products WHERE sku = 'LM-5';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 7955, 1600, 210 FROM products WHERE sku = 'LM-10';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 9990, 2320, 240 FROM products WHERE sku = 'LM-15';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 12710, 2320, 360 FROM products WHERE sku = 'LM-20';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 18362, 3700, 470 FROM products WHERE sku = 'LM-30';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 24739, 4600, 600 FROM products WHERE sku = 'LM-40';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 29782, 4770, 700 FROM products WHERE sku = 'LM-50';
INSERT OR IGNORE INTO product_costs (product_id, bulb_cost, box_cost, carton_cost) SELECT id, 34692, 5540, 1000 FROM products WHERE sku = 'LM-60';

-- Viết tay thay cho bản drizzle-kit sinh ra. Bản sinh tự động dựng lại bảng (DROP TABLE
-- inventory_transactions) để thêm CHECK: trên D1 PRAGMA foreign_keys=OFF không có tác dụng nên
-- DROP TABLE sẽ xoá dây chuyền inventory_transaction_items. ADD COLUMN kèm CHECK ở mức cột cho cùng
-- ràng buộc mà không đụng dữ liệu cũ (phiếu cũ: không chiết khấu).
ALTER TABLE `inventory_transactions` ADD `discount_percent` real CHECK (`discount_percent` IS NULL OR (`discount_percent` > 0 AND `discount_percent` <= 100));--> statement-breakpoint
ALTER TABLE `inventory_transactions` ADD `discount_amount` integer DEFAULT 0 NOT NULL CHECK (`discount_amount` >= 0);

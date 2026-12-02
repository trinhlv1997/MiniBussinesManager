-- Deletes are now real DELETEs instead of setting deleted_at (smaller tables, fewer rows read on D1 free).
-- 1. Triggers that read deleted_at must go before the column can be dropped.
DROP TRIGGER IF EXISTS trg_products_soft_delete_guard;--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_items_insert_live_product;--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_items_update_live_product;--> statement-breakpoint

-- 2. Purge rows that were already soft-deleted. None of them is used by a stock document
--    (products were guarded by a trigger; production had no such customers/employees).
--    Notes cascade; leads, care employee, user and strategy links are set to NULL by their FKs.
DELETE FROM leads WHERE deleted_at IS NOT NULL;--> statement-breakpoint
DELETE FROM customers WHERE deleted_at IS NOT NULL;--> statement-breakpoint
DELETE FROM employees WHERE deleted_at IS NOT NULL;--> statement-breakpoint
DELETE FROM products WHERE deleted_at IS NOT NULL;--> statement-breakpoint

-- 3. Indexes no longer filter on deleted_at, then drop the column.
DROP INDEX `customers_code_unique`;--> statement-breakpoint
DROP INDEX `customers_type_idx`;--> statement-breakpoint
DROP INDEX `customers_tier_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_code_unique` ON `customers` (`code`);--> statement-breakpoint
CREATE INDEX `customers_type_idx` ON `customers` (`type`);--> statement-breakpoint
CREATE INDEX `customers_tier_idx` ON `customers` (`tier`);--> statement-breakpoint
ALTER TABLE `customers` DROP COLUMN `deleted_at`;--> statement-breakpoint
DROP INDEX `employees_code_unique`;--> statement-breakpoint
DROP INDEX `employees_status_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `employees_code_unique` ON `employees` (`code`);--> statement-breakpoint
CREATE INDEX `employees_status_idx` ON `employees` (`status`);--> statement-breakpoint
ALTER TABLE `employees` DROP COLUMN `deleted_at`;--> statement-breakpoint
DROP INDEX `products_sku_unique`;--> statement-breakpoint
DROP INDEX `products_category_idx`;--> statement-breakpoint
DROP INDEX `products_status_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `products_status_idx` ON `products` (`status`);--> statement-breakpoint
ALTER TABLE `products` DROP COLUMN `deleted_at`;--> statement-breakpoint
ALTER TABLE `leads` DROP COLUMN `deleted_at`;--> statement-breakpoint

-- 4. Records that appear on stock documents keep the ledger whole: they cannot be deleted
--    (products are retired as 'discontinued', employees as 'resigned'). Named errors instead of a bare FK failure.
CREATE TRIGGER trg_products_delete_guard
BEFORE DELETE ON products
WHEN EXISTS (SELECT 1 FROM inventory_transaction_items WHERE product_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'PRODUCT_HAS_INVENTORY_HISTORY');
END;
--> statement-breakpoint
CREATE TRIGGER trg_customers_delete_guard
BEFORE DELETE ON customers
WHEN EXISTS (SELECT 1 FROM inventory_transactions WHERE customer_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'CUSTOMER_HAS_INVENTORY_HISTORY');
END;
--> statement-breakpoint
CREATE TRIGGER trg_employees_delete_guard
BEFORE DELETE ON employees
WHEN EXISTS (SELECT 1 FROM inventory_transactions WHERE employee_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'EMPLOYEE_HAS_INVENTORY_HISTORY');
END;

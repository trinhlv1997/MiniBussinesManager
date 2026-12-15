CREATE TABLE `cashbook_categories` (
	`id` integer PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "cashbook_categories_type_check" CHECK("cashbook_categories"."type" IN ('income', 'expense'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cashbook_categories_type_name_unique` ON `cashbook_categories` (`type`,`name`);--> statement-breakpoint
CREATE TABLE `cashbook_entries` (
	`id` integer PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`category_id` integer NOT NULL,
	`amount` integer NOT NULL,
	`entry_date` text NOT NULL,
	`payment_method` text DEFAULT 'cash' NOT NULL,
	`note` text,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `cashbook_categories`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "cashbook_entries_type_check" CHECK("cashbook_entries"."type" IN ('income', 'expense')),
	CONSTRAINT "cashbook_entries_amount_check" CHECK("cashbook_entries"."amount" > 0),
	CONSTRAINT "cashbook_entries_method_check" CHECK("cashbook_entries"."payment_method" IN ('cash', 'bank'))
);
--> statement-breakpoint
CREATE INDEX `cashbook_entries_date_idx` ON `cashbook_entries` (`entry_date`);--> statement-breakpoint
CREATE INDEX `cashbook_entries_category_idx` ON `cashbook_entries` (`category_id`);--> statement-breakpoint
-- Danh mục mặc định; Admin thêm / đổi tên / xoá ở màn Thu - Chi.
INSERT INTO `cashbook_categories` (`type`, `name`) VALUES
  ('expense', 'Tiền điện'),
  ('expense', 'Tiền nước'),
  ('expense', 'Tiền mạng'),
  ('expense', 'Thuê mặt bằng'),
  ('expense', 'Lương nhân viên'),
  ('expense', 'Vận chuyển'),
  ('expense', 'Văn phòng phẩm'),
  ('expense', 'Chi khác'),
  ('income', 'Thu bán hàng ngoài phiếu'),
  ('income', 'Thu khác');

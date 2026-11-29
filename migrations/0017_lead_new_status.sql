-- Khách tiềm năng: thêm trạng thái 'new' (Chưa liên hệ) và cho phép để trống ngày bắt đầu chăm sóc.
-- Dựng lại bảng leads (SQLite không sửa được CHECK / NOT NULL). Không bảng nào trỏ tới leads nên DROP an toàn; dữ liệu chép nguyên.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_leads` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`address` text,
	`note` text,
	`pic_employee_id` integer,
	`potential` text DEFAULT 'medium' NOT NULL,
	`start_date` text,
	`tier` text DEFAULT 'normal' NOT NULL,
	`source` text,
	`status` text DEFAULT 'new' NOT NULL,
	`lost_reason` text,
	`customer_id` integer,
	`converted_at` text,
	`converted_by` integer,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`pic_employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`converted_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "leads_potential_check" CHECK("__new_leads"."potential" IN ('high', 'medium', 'low')),
	CONSTRAINT "leads_tier_check" CHECK("__new_leads"."tier" IN ('basic', 'normal', 'vip')),
	CONSTRAINT "leads_status_check" CHECK("__new_leads"."status" IN ('new', 'caring', 'converted', 'lost')),
	CONSTRAINT "leads_source_check" CHECK("__new_leads"."source" IS NULL OR "__new_leads"."source" IN ('facebook', 'zalo', 'tiktok', 'google', 'website', 'referral', 'other'))
);
--> statement-breakpoint
INSERT INTO `__new_leads`("id", "name", "phone", "address", "note", "pic_employee_id", "potential", "start_date", "tier", "source", "status", "lost_reason", "customer_id", "converted_at", "converted_by", "search_text", "created_by", "updated_by", "created_at", "updated_at", "deleted_at") SELECT "id", "name", "phone", "address", "note", "pic_employee_id", "potential", "start_date", "tier", "source", "status", "lost_reason", "customer_id", "converted_at", "converted_by", "search_text", "created_by", "updated_by", "created_at", "updated_at", "deleted_at" FROM `leads`;--> statement-breakpoint
DROP TABLE `leads`;--> statement-breakpoint
ALTER TABLE `__new_leads` RENAME TO `leads`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `leads_status_idx` ON `leads` (`status`,`start_date`);--> statement-breakpoint
CREATE INDEX `leads_pic_idx` ON `leads` (`pic_employee_id`);--> statement-breakpoint
CREATE INDEX `leads_phone_idx` ON `leads` (`phone`);
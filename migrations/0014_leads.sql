-- Khách tiềm năng từ quảng cáo (màn hình Khách tiềm năng). Chỉ thêm bảng mới.
CREATE TABLE `leads` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`address` text,
	`note` text,
	`pic_employee_id` integer,
	`potential` text DEFAULT 'medium' NOT NULL,
	`start_date` text NOT NULL,
	`tier` text DEFAULT 'normal' NOT NULL,
	`source` text,
	`status` text DEFAULT 'caring' NOT NULL,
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
	CONSTRAINT "leads_potential_check" CHECK("leads"."potential" IN ('high', 'medium', 'low')),
	CONSTRAINT "leads_tier_check" CHECK("leads"."tier" IN ('basic', 'normal', 'vip')),
	CONSTRAINT "leads_status_check" CHECK("leads"."status" IN ('caring', 'converted', 'lost')),
	CONSTRAINT "leads_source_check" CHECK("leads"."source" IS NULL OR "leads"."source" IN ('facebook', 'zalo', 'tiktok', 'google', 'website', 'referral', 'other'))
);
--> statement-breakpoint
CREATE INDEX `leads_status_idx` ON `leads` (`status`,`start_date`);--> statement-breakpoint
CREATE INDEX `leads_pic_idx` ON `leads` (`pic_employee_id`);--> statement-breakpoint
CREATE INDEX `leads_phone_idx` ON `leads` (`phone`);
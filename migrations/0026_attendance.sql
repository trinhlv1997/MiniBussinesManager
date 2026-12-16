-- Chấm công (shared/attendance.ts): bảng chấm công theo ngày, cờ bật chức năng và IP wifi văn phòng trong Cài đặt.
CREATE TABLE `attendance_records` (
	`id` integer PRIMARY KEY NOT NULL,
	`employee_id` integer NOT NULL,
	`work_date` text NOT NULL,
	`check_in_at` text NOT NULL,
	`check_out_at` text,
	`check_in_ip` text,
	`check_out_ip` text,
	`source` text DEFAULT 'self' NOT NULL,
	`note` text,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "attendance_source_check" CHECK("attendance_records"."source" IN ('self', 'admin')),
	CONSTRAINT "attendance_out_after_in_check" CHECK("attendance_records"."check_out_at" IS NULL OR "attendance_records"."check_out_at" > "attendance_records"."check_in_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_employee_day_unique` ON `attendance_records` (`employee_id`,`work_date`);--> statement-breakpoint
CREATE INDEX `attendance_work_date_idx` ON `attendance_records` (`work_date`);--> statement-breakpoint
ALTER TABLE `company_settings` ADD `attendance_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `office_ips` text DEFAULT '' NOT NULL;
ALTER TABLE `company_settings` ADD `work_morning_start` text DEFAULT '08:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `work_morning_end` text DEFAULT '12:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `work_afternoon_start` text DEFAULT '13:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `work_afternoon_end` text DEFAULT '17:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `attendance_window_minutes` integer DEFAULT 30 NOT NULL;
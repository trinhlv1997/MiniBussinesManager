ALTER TABLE `company_settings` ADD `holidays` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `work_month_start_day` integer DEFAULT 1 NOT NULL;
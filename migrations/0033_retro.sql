CREATE TABLE `retro_cards` (
	`id` integer PRIMARY KEY NOT NULL,
	`period_id` integer NOT NULL,
	`column_key` text NOT NULL,
	`content` text NOT NULL,
	`pic_user_id` integer,
	`pic_all` integer DEFAULT false NOT NULL,
	`pic_name` text,
	`progress` integer,
	`status` text DEFAULT 'todo' NOT NULL,
	`sort_order` real DEFAULT 0 NOT NULL,
	`task_id` integer,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`period_id`) REFERENCES `retro_periods`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pic_user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "retro_cards_column_check" CHECK("retro_cards"."column_key" IN ('issue', 'achieved', 'goal')),
	CONSTRAINT "retro_cards_status_check" CHECK("retro_cards"."status" IN ('todo', 'doing', 'done')),
	CONSTRAINT "retro_cards_progress_check" CHECK("retro_cards"."progress" IS NULL OR ("retro_cards"."progress" BETWEEN 0 AND 100))
);
--> statement-breakpoint
CREATE INDEX `retro_cards_period_idx` ON `retro_cards` (`period_id`,`column_key`,`sort_order`);--> statement-breakpoint
CREATE INDEX `retro_cards_task_idx` ON `retro_cards` (`task_id`);--> statement-breakpoint
CREATE TABLE `retro_periods` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`retro_date` text NOT NULL,
	`slogan` text DEFAULT 'Win Win – Ai ai cũng phải cố gắng' NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `retro_periods_name_unique` ON `retro_periods` (`name`);--> statement-breakpoint
CREATE INDEX `retro_periods_date_idx` ON `retro_periods` (`retro_date`);
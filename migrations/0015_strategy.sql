-- Màn hình Chiến lược: tab chiến lược, mục tiêu / KPI, kế hoạch hành động. Chỉ thêm bảng mới + 5 tab mặc định.
CREATE TABLE `strategies` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text DEFAULT 'blue' NOT NULL,
	`icon` text DEFAULT 'target' NOT NULL,
	`description` text,
	`hidden` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `strategies_order_idx` ON `strategies` (`sort_order`,`id`);--> statement-breakpoint
CREATE TABLE `strategy_actions` (
	`id` integer PRIMARY KEY NOT NULL,
	`strategy_id` integer NOT NULL,
	`title` text NOT NULL,
	`owner_employee_id` integer,
	`due_date` text,
	`done` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `strategy_actions_strategy_idx` ON `strategy_actions` (`strategy_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `strategy_goals` (
	`id` integer PRIMARY KEY NOT NULL,
	`strategy_id` integer NOT NULL,
	`title` text NOT NULL,
	`unit` text,
	`target` real NOT NULL,
	`current` real DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_goals_strategy_idx` ON `strategy_goals` (`strategy_id`,`sort_order`);--> statement-breakpoint
INSERT INTO `strategies` (`name`, `color`, `icon`, `sort_order`, `description`) VALUES
  ('Sale', 'blue', 'trending-up', 10, 'Mục tiêu doanh số, kênh bán và cách chốt đơn.'),
  ('Chăm sóc khách hàng', 'emerald', 'heart-handshake', 20, 'Giữ chân khách cũ, chăm sóc sau bán và xử lý phản hồi.'),
  ('Đi thị trường / Đại lý', 'amber', 'map-pinned', 30, 'Mở rộng và phát triển hệ thống đại lý, nhà phân phối theo khu vực.'),
  ('Marketing (quảng cáo, livestream)', 'rose', 'megaphone', 40, 'Quảng cáo, livestream và nội dung để tạo khách tiềm năng.'),
  ('Sản phẩm & nguồn hàng OEM', 'violet', 'factory', 50, 'Danh mục sản phẩm, nhà cung cấp và hàng gia công OEM.');

CREATE TABLE `price_changes` (
	`id` integer PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`product_id` integer,
	`field` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_by` integer,
	`changed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`changed_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "price_changes_scope_check" CHECK("price_changes"."scope" IN ('product', 'settings', 'discount'))
);
--> statement-breakpoint
CREATE INDEX `price_changes_product_idx` ON `price_changes` (`product_id`,`id`);--> statement-breakpoint
CREATE INDEX `price_changes_changed_idx` ON `price_changes` (`changed_at`);--> statement-breakpoint
CREATE TABLE `pricing_discount_tiers` (
	`id` integer PRIMARY KEY NOT NULL,
	`min_order_value` integer NOT NULL,
	`rate` real NOT NULL,
	CONSTRAINT "pricing_discount_tiers_min_check" CHECK("pricing_discount_tiers"."min_order_value" >= 0),
	CONSTRAINT "pricing_discount_tiers_rate_check" CHECK("pricing_discount_tiers"."rate" >= 0 AND "pricing_discount_tiers"."rate" < 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pricing_discount_tiers_min_unique` ON `pricing_discount_tiers` (`min_order_value`);--> statement-breakpoint
CREATE TABLE `pricing_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`operating_cost` integer NOT NULL,
	`shipping_cost` integer NOT NULL,
	`box_ratio` real NOT NULL,
	`include_carton` integer NOT NULL,
	`dealer_ratio` real NOT NULL,
	`updated_by` integer,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "pricing_settings_single_row" CHECK("pricing_settings"."id" = 1),
	CONSTRAINT "pricing_settings_costs_check" CHECK("pricing_settings"."operating_cost" >= 0 AND "pricing_settings"."shipping_cost" >= 0),
	CONSTRAINT "pricing_settings_ratio_check" CHECK("pricing_settings"."box_ratio" BETWEEN 0 AND 1 AND "pricing_settings"."dealer_ratio" BETWEEN 0 AND 1)
);
--> statement-breakpoint
CREATE TABLE `product_costs` (
	`product_id` integer PRIMARY KEY NOT NULL,
	`bulb_cost` integer DEFAULT 0 NOT NULL,
	`box_cost` integer DEFAULT 0 NOT NULL,
	`carton_cost` integer DEFAULT 0 NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "product_costs_check" CHECK("product_costs"."bulb_cost" >= 0 AND "product_costs"."box_cost" >= 0 AND "product_costs"."carton_cost" >= 0)
);
--> statement-breakpoint
-- Số liệu ban đầu (sửa được ở Bảng giá & Chiết khấu → Thông số chung / Chiết khấu).
INSERT INTO `pricing_settings` (`id`, `operating_cost`, `shipping_cost`, `box_ratio`, `include_carton`, `dealer_ratio`) VALUES (1, 1746, 1250, 0.6, 1, 0.55);--> statement-breakpoint
INSERT INTO `pricing_discount_tiers` (`min_order_value`, `rate`) VALUES (0, 0), (50000000, 0.05), (200000000, 0.1), (400000000, 0.12);

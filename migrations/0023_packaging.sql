CREATE TABLE `packaging_items` (
	`id` integer PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`unit_cost` integer DEFAULT 0 NOT NULL,
	`supplier` text,
	`min_stock` integer DEFAULT 0 NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`note` text,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`updated_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "packaging_items_unit_cost_check" CHECK("packaging_items"."unit_cost" >= 0),
	CONSTRAINT "packaging_items_min_stock_check" CHECK("packaging_items"."min_stock" >= 0),
	CONSTRAINT "packaging_items_quantity_check" CHECK("packaging_items"."quantity" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `packaging_items_code_unique` ON `packaging_items` (`code`);--> statement-breakpoint
CREATE TABLE `packaging_movements` (
	`id` integer PRIMARY KEY NOT NULL,
	`item_id` integer NOT NULL,
	`type` text NOT NULL,
	`quantity_delta` integer NOT NULL,
	`balance_after` integer NOT NULL,
	`unit_cost` integer,
	`movement_date` text NOT NULL,
	`note` text,
	`created_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `packaging_items`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "packaging_movements_type_check" CHECK("packaging_movements"."type" IN ('import', 'export', 'adjust'))
);
--> statement-breakpoint
CREATE INDEX `packaging_movements_item_idx` ON `packaging_movements` (`item_id`,`id`);--> statement-breakpoint
CREATE TABLE `product_packaging` (
	`product_id` integer NOT NULL,
	`item_id` integer NOT NULL,
	`quantity` real NOT NULL,
	PRIMARY KEY(`product_id`, `item_id`),
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `packaging_items`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "product_packaging_quantity_check" CHECK("product_packaging"."quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX `product_packaging_item_idx` ON `product_packaging` (`item_id`);
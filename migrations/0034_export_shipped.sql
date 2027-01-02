CREATE TABLE `inventory_shipments` (
	`transaction_id` integer PRIMARY KEY NOT NULL,
	`shipped_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`shipped_by` integer,
	FOREIGN KEY (`transaction_id`) REFERENCES `inventory_transactions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shipped_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE set null
);

ALTER TABLE `company_settings` ADD `vat_rate` integer DEFAULT 8 NOT NULL;--> statement-breakpoint
ALTER TABLE `company_settings` ADD `vat_default` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `inventory_transactions` ADD `vat_rate` integer;
CREATE TABLE `billing_accounts` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`on` integer DEFAULT false NOT NULL,
	`fee_bp` integer DEFAULT 0 NOT NULL,
	`minimum_pence` integer,
	`bill_from` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`number` text NOT NULL,
	`period` text NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`takings_pence` integer NOT NULL,
	`fee_bp` integer NOT NULL,
	`fee_pence` integer NOT NULL,
	`minimum_pence` integer,
	`top_up_pence` integer NOT NULL,
	`vat_bp` integer NOT NULL,
	`vat_pence` integer NOT NULL,
	`total_pence` integer NOT NULL,
	`status` text DEFAULT 'due' NOT NULL,
	`issued_at` integer NOT NULL,
	`due_at` integer NOT NULL,
	`paid_at` integer,
	`note` text DEFAULT '' NOT NULL,
	`seller` text NOT NULL,
	`buyer_name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_number_unique` ON `invoices` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_period_idx` ON `invoices` (`tenant_id`,`period`);--> statement-breakpoint
CREATE INDEX `invoices_tenant_idx` ON `invoices` (`tenant_id`,`issued_at`);
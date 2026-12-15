CREATE TABLE `payment_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`provider` text NOT NULL,
	`environment` text NOT NULL,
	`merchant_id` text NOT NULL,
	`business_name` text DEFAULT '' NOT NULL,
	`location_id` text,
	`location_name` text,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`expires_at` integer,
	`status` text DEFAULT 'connected' NOT NULL,
	`last_error` text,
	`connected_by` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`refreshed_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_connections_brand_idx` ON `payment_connections` (`brand_id`);--> statement-breakpoint
CREATE INDEX `payment_connections_merchant_idx` ON `payment_connections` (`provider`,`merchant_id`);
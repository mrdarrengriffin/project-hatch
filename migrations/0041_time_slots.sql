CREATE TABLE `slot_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`location_id` text NOT NULL,
	`order_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`portions` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `slot_bookings_slot_idx` ON `slot_bookings` (`tenant_id`,`brand_id`,`location_id`,`starts_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `slot_bookings_order_idx` ON `slot_bookings` (`order_id`,`starts_at`);--> statement-breakpoint
CREATE TABLE `slot_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`location_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`slot_limit` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `slot_changes_slot_idx` ON `slot_changes` (`tenant_id`,`brand_id`,`location_id`,`starts_at`);--> statement-breakpoint
ALTER TABLE `items` ADD `portions` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `collect_at` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `queue_at` integer;
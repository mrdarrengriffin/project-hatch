CREATE TABLE `order_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`order_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`origin` text NOT NULL,
	`lang` text DEFAULT 'en' NOT NULL,
	`remind_before` integer,
	`reminded_at` integer,
	`ready_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_alerts_order_endpoint_idx` ON `order_alerts` (`order_id`,`endpoint`);--> statement-breakpoint
CREATE INDEX `order_alerts_due_idx` ON `order_alerts` (`reminded_at`,`tenant_id`);--> statement-breakpoint
ALTER TABLE `order_statuses` ADD `ready` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `order_statuses` SET `ready` = 1 WHERE `closed` = 0 AND lower(trim(`name`)) IN ('ready', 'ready to collect', 'ready for collection');

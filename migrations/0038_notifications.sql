CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`device_id` text NOT NULL,
	`device_kind` text NOT NULL,
	`device_name` text NOT NULL,
	`kind` text NOT NULL,
	`level` text NOT NULL,
	`what` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`end_reason` text,
	`times` integer DEFAULT 1 NOT NULL,
	`kds_seen_at` integer,
	`kds_cleared_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `notifications_tenant_idx` ON `notifications` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_live_idx` ON `notifications` (`device_id`,`kind`) WHERE ended_at is null;--> statement-breakpoint
ALTER TABLE `users` ADD `notifications_seen_at` integer;
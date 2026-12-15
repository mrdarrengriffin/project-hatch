PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`brand_id` text,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`pairing_code` text,
	`token_hash` text,
	`external_id` text,
	`terminal_id` text,
	`printer_id` text,
	`paired_at` integer,
	`last_seen_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_devices`("id", "tenant_id", "brand_id", "kind", "name", "status", "pairing_code", "token_hash", "external_id", "terminal_id", "printer_id", "paired_at", "last_seen_at", "created_at") SELECT "id", "tenant_id", "brand_id", "kind", "name", 'active', "pairing_code", "token_hash", "external_id", "terminal_id", "printer_id", "paired_at", "last_seen_at", "created_at" FROM `devices`;--> statement-breakpoint
DROP TABLE `devices`;--> statement-breakpoint
ALTER TABLE `__new_devices` RENAME TO `devices`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `devices_brand_idx` ON `devices` (`tenant_id`,`brand_id`);--> statement-breakpoint
CREATE INDEX `devices_token_idx` ON `devices` (`token_hash`);
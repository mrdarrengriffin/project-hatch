CREATE TABLE `logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tenant_id` text,
	`level` text NOT NULL,
	`area` text NOT NULL,
	`message` text NOT NULL,
	`context` text,
	`request_id` text,
	`source` text DEFAULT '' NOT NULL,
	`actor` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `logs_tenant_idx` ON `logs` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `logs_at_idx` ON `logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `logs_request_idx` ON `logs` (`request_id`);--> statement-breakpoint
ALTER TABLE `tenants` ADD `detailed_logs_until` integer;--> statement-breakpoint
ALTER TABLE `problems` ADD `request_id` text;
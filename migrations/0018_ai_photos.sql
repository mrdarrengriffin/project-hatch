CREATE TABLE `ai_generations` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`feature` text NOT NULL,
	`model` text NOT NULL,
	`subject` text NOT NULL,
	`subject_id` text NOT NULL,
	`prompt` text,
	`status` text NOT NULL,
	`message` text,
	`source_key` text,
	`result_key` text,
	`log_ids` text DEFAULT '[]' NOT NULL,
	`cost_micros` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ai_generations_tenant_idx` ON `ai_generations` (`tenant_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `items` ADD `original_image_key` text;
CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`number` integer NOT NULL,
	`area` text NOT NULL,
	`severity` text NOT NULL,
	`message` text NOT NULL,
	`order_id` text,
	`order_label` text,
	`photo_key` text,
	`page` text DEFAULT '' NOT NULL,
	`source` text NOT NULL,
	`reporter` text DEFAULT '' NOT NULL,
	`request_id` text,
	`detailed_logs` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`status_changed_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issues_tenant_number_idx` ON `issues` (`tenant_id`,`number`);--> statement-breakpoint
CREATE INDEX `issues_status_idx` ON `issues` (`status`,`created_at`);
ALTER TABLE `payment_connections` ADD `currency` text DEFAULT 'GBP' NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `checked_at` integer;
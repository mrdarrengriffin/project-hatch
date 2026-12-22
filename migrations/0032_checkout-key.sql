ALTER TABLE `orders` ADD `checkout_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_checkout_key_idx` ON `orders` (`tenant_id`,`checkout_key`);
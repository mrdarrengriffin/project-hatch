CREATE TABLE `option_stock` (
	`tenant_id` text NOT NULL,
	`option_id` text NOT NULL,
	`stock_item_id` text NOT NULL,
	`qty` integer NOT NULL,
	PRIMARY KEY(`option_id`, `stock_item_id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`option_id`) REFERENCES `options`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `option_stock_tenant_idx` ON `option_stock` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `product_stock` (
	`tenant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`stock_item_id` text NOT NULL,
	`qty` integer NOT NULL,
	PRIMARY KEY(`product_id`, `stock_item_id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `product_stock_tenant_idx` ON `product_stock` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `stock_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`unit` text DEFAULT 'each' NOT NULL,
	`low_stock_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_items_tenant_idx` ON `stock_items` (`tenant_id`);
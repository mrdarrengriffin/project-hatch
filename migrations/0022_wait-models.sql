CREATE TABLE `wait_models` (
	`tenant_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`base_tenths` integer NOT NULL,
	`per_order_tenths` integer NOT NULL,
	`samples` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `brand_id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE no action
);

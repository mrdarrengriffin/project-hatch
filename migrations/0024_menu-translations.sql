CREATE TABLE `menu_translations` (
	`tenant_id` text NOT NULL,
	`lang` text NOT NULL,
	`source` text NOT NULL,
	`text` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `lang`, `source`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);

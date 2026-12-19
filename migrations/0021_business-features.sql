CREATE TABLE `business_features` (
	`tenant_id` text NOT NULL,
	`feature` text NOT NULL,
	`until` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`tenant_id`, `feature`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
-- Existing businesses keep what they had (D58): stock tracking for all, AI where it was switched on.
INSERT INTO `business_features` (`tenant_id`, `feature`) SELECT `id`, 'stock' FROM `tenants`;
--> statement-breakpoint
INSERT INTO `business_features` (`tenant_id`, `feature`) SELECT `tenant_id`, 'ai' FROM `business_ai` WHERE `enabled` = 1;
--> statement-breakpoint
ALTER TABLE `business_ai` DROP COLUMN `enabled`;
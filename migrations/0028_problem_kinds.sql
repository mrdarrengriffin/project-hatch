ALTER TABLE `problems` ADD `level` text DEFAULT 'fault' NOT NULL;--> statement-breakpoint
ALTER TABLE `problems` ADD `kind` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `problems` ADD `dealt_with_at` integer;--> statement-breakpoint
ALTER TABLE `problems` ADD `dealt_with_by` text;--> statement-breakpoint
-- Problems kept before #41: each message is its own kind, and the ones Hatch handled are notices.
UPDATE `problems` SET `kind` = substr(`message`, 1, 300);--> statement-breakpoint
UPDATE `problems` SET `level` = 'notice' WHERE `message` LIKE '%bad signature was ignored%' OR `detail` LIKE '%link has expired%';

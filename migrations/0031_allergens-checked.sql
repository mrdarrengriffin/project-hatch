ALTER TABLE `items` ADD `allergens_checked` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Existing extras haven't had their diet checked either: not set, so they suit no diet until staff say (#46, D68).
UPDATE `modifiers` SET `diet` = 'unset';

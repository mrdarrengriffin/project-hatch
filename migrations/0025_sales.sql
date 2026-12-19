ALTER TABLE `items` ADD `sale_ends_at` integer;--> statement-breakpoint
ALTER TABLE `variations` ADD `sale_price_pence` integer;--> statement-breakpoint
-- Sale is now a price, not a badge (#19): a dish marked Sale without prices just loses the label.
UPDATE `items` SET `badge` = NULL WHERE `badge` = 'sale';

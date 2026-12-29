ALTER TABLE `locations` ADD `book_ahead` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `customer_phone` text DEFAULT '' NOT NULL;
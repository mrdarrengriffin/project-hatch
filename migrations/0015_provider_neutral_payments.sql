-- Payment providers (D49): neutral ids instead of Square's, and which provider took each card payment.
ALTER TABLE `payments` RENAME COLUMN `square_checkout_id` TO `provider_checkout_id`;--> statement-breakpoint
ALTER TABLE `payments` RENAME COLUMN `square_payment_id` TO `provider_payment_id`;--> statement-breakpoint
ALTER TABLE `payments` ADD `provider` text;--> statement-breakpoint
UPDATE `payments` SET `provider` = CASE WHEN `provider_checkout_id` LIKE 'sim\_%' ESCAPE '\' THEN 'simulator' ELSE 'square' END WHERE `provider_checkout_id` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` RENAME COLUMN `square_refund_id` TO `provider_refund_id`;--> statement-breakpoint
UPDATE `devices` SET `info` = json_set(`info`, '$.provider', 'square') WHERE `kind` = 'terminal' AND `info` IS NOT NULL;--> statement-breakpoint
-- Unused since payment_connections replaced it.
DROP TABLE `square_connections`;

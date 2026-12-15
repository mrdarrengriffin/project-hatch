DROP INDEX `payment_connections_brand_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `payment_connections_brand_env_idx` ON `payment_connections` (`brand_id`,`environment`);
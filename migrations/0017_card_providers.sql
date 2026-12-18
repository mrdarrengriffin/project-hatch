-- Card providers (D49): a brand can connect several, one live and one test connection each.
DROP INDEX IF EXISTS `payment_connections_brand_env_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `payment_connections_brand_provider_env_idx` ON `payment_connections` (`brand_id`,`provider`,`environment`);

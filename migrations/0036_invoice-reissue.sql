DROP INDEX `invoices_period_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_period_idx` ON `invoices` (`tenant_id`,`period`) WHERE "invoices"."status" <> 'void';
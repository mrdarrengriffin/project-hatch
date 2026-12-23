ALTER TABLE `ai_generations` ADD `look` text;--> statement-breakpoint
ALTER TABLE `ai_generations` ADD `framing` text;--> statement-breakpoint
ALTER TABLE `ai_generations` ADD `repaired` integer DEFAULT false NOT NULL;
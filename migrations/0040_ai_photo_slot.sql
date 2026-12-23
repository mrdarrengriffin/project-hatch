ALTER TABLE `ai_generations` ADD `finished` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- AI photos already on a menu fill their dish's slot (D83): until now, using one cleared its key.
UPDATE `ai_generations` SET `finished` = 1, `result_key` = (SELECT i.`image_key` FROM `items` i WHERE i.`id` = `ai_generations`.`subject_id`)
WHERE `feature` = 'menu-photos' AND `status` = 'used' AND `result_key` IS NULL
AND EXISTS (SELECT 1 FROM `items` i WHERE i.`id` = `ai_generations`.`subject_id` AND i.`tenant_id` = `ai_generations`.`tenant_id` AND i.`original_image_key` = `ai_generations`.`source_key`)
AND `created_at` = (SELECT max(g.`created_at`) FROM `ai_generations` g WHERE g.`subject_id` = `ai_generations`.`subject_id` AND g.`feature` = 'menu-photos' AND g.`status` = 'used');

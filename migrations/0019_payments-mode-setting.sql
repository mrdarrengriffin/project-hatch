-- Payments settings: `squareMode` is now `mode` (card providers, D49). Same values: live or test.
UPDATE `settings`
SET `values` = json_remove(json_set(`values`, '$.mode', json_extract(`values`, '$.squareMode')), '$.squareMode')
WHERE `group` = 'payments' AND json_type(`values`, '$.squareMode') IS NOT NULL;

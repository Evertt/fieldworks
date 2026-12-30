DROP INDEX `workforce_journey_company`;--> statement-breakpoint
ALTER TABLE `workforce_journey` ADD `company_order_id` integer;--> statement-breakpoint
ALTER TABLE `workforce_journey` ADD `company_site_id` integer;--> statement-breakpoint
-- The packed key was `order:YYYY-MM-DD:previous stop`; its day is the row's own.
UPDATE workforce_journey SET
  company_order_id = CAST(substr(company_key, 1, instr(company_key, ':') - 1) AS INTEGER),
  company_site_id = CAST(substr(company_key, instr(company_key, ':') + 12) AS INTEGER)
WHERE company_key IS NOT NULL;
--> statement-breakpoint
-- Restored rows use the same columns as their live table.
UPDATE deletion_row SET "values" = json_remove(json_set("values",
  '$.company_order_id', CAST(substr(json_extract("values", '$.company_key'), 1, instr(json_extract("values", '$.company_key'), ':') - 1) AS INTEGER),
  '$.company_site_id', CAST(substr(json_extract("values", '$.company_key'), instr(json_extract("values", '$.company_key'), ':') + 12) AS INTEGER)
), '$.company_key') WHERE table_name = 'workforce_journey';
--> statement-breakpoint
CREATE UNIQUE INDEX `workforce_journey_company` ON `workforce_journey` (`organization_id`,`engineer_id`,`day`,`company_order_id`,`company_site_id`);--> statement-breakpoint
ALTER TABLE `workforce_journey` DROP COLUMN `company_key`;
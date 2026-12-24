CREATE TABLE `automation_customer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`automation_id` integer NOT NULL,
	`customer_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`automation_id`) REFERENCES `automation`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automation_customer_pair` ON `automation_customer` (`organization_id`,`automation_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `automation_customer_customer` ON `automation_customer` (`organization_id`,`customer_id`);--> statement-breakpoint
ALTER TABLE `automation` ADD `only_types` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `automation` ADD `only_priorities` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `automation` ADD `limit_customers` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE automation SET only_types = CASE WHEN only_type IS NULL THEN '[]' ELSE json_array(only_type) END,
 only_priorities = CASE WHEN only_priority IS NULL THEN '[]' ELSE json_array(only_priority) END;
--> statement-breakpoint
-- Undo stores raw SQL values. Keep JSON columns as strings inside the captured object.
UPDATE deletion_row SET "values" = json_remove(json_set("values",
 '$.only_types', printf('%s', CASE WHEN json_extract("values",'$.only_type') IS NULL THEN '[]' ELSE json_array(json_extract("values",'$.only_type')) END),
 '$.only_priorities', printf('%s', CASE WHEN json_extract("values",'$.only_priority') IS NULL THEN '[]' ELSE json_array(json_extract("values",'$.only_priority')) END),
 '$.limit_customers',0), '$.only_type', '$.only_priority')
 WHERE table_name='automation' AND cleared=0;
--> statement-breakpoint
ALTER TABLE `automation` DROP COLUMN `only_type`;--> statement-breakpoint
ALTER TABLE `automation` DROP COLUMN `only_priority`;
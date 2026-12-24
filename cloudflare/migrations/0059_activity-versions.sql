-- Restored rows use the same columns as their live table.
UPDATE deletion_row SET "values" = json_remove("values", '$.revision')
 WHERE table_name IN ('purchase_order', 'supplier', 'workforce_time');
--> statement-breakpoint
ALTER TABLE `purchase_order` DROP COLUMN `revision`;--> statement-breakpoint
ALTER TABLE `supplier` DROP COLUMN `revision`;--> statement-breakpoint
ALTER TABLE `workforce_time` DROP COLUMN `revision`;
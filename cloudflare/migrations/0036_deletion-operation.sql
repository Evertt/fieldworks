ALTER TABLE `deletion` ADD `operation` text DEFAULT 'record.delete' NOT NULL;--> statement-breakpoint
-- Deletions kept from before: an order has its own way back, the rest any removal's.
UPDATE `deletion` SET `operation` = 'orders.delete' WHERE `subject_type` = 'order';

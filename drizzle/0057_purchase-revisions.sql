ALTER TABLE `purchase_order` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `supplier` ADD `revision` integer DEFAULT 1 NOT NULL;
ALTER TABLE `order_note` ADD `client_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `order_note_key` ON `order_note` (`organization_id`,`client_key`);
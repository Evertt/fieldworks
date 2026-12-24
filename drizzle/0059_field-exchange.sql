CREATE TABLE `schedule_stop` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`order_id` integer NOT NULL,
	`day` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `schedule_stop_worker_order` ON `schedule_stop` (`organization_id`,`engineer_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `schedule_stop_order` ON `schedule_stop` (`organization_id`,`order_id`);--> statement-breakpoint
ALTER TABLE `partner_share` ADD `selected_photos` text;--> statement-breakpoint
ALTER TABLE `purchase_order` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `supplier` ADD `revision` integer DEFAULT 1 NOT NULL;
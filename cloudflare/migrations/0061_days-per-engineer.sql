CREATE TABLE `order_worker_days` (
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`engineer_id` integer NOT NULL,
	`from_day` integer NOT NULL,
	`until_day` integer NOT NULL,
	PRIMARY KEY(`order_id`, `engineer_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_worker_days_organization_order` ON `order_worker_days` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_worker_days_engineer` ON `order_worker_days` (`organization_id`,`engineer_id`);--> statement-breakpoint
DROP INDEX `schedule_stop_worker_order`;--> statement-breakpoint
CREATE UNIQUE INDEX `schedule_stop_worker_order_day` ON `schedule_stop` (`organization_id`,`engineer_id`,`order_id`,`day`);
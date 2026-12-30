CREATE TABLE `manual_distance` (
	`organization_id` text NOT NULL,
	`entry_id` integer NOT NULL,
	`leg` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`route` text NOT NULL,
	`day` text NOT NULL,
	`kilometres` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `entry_id`, `leg`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`entry_id`) REFERENCES `order_time`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `manual_distance_route` ON `manual_distance` (`organization_id`,`engineer_id`,`route`,`day`);--> statement-breakpoint
CREATE INDEX `manual_distance_day` ON `manual_distance` (`organization_id`,`day`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_time_organization_id` ON `order_time` (`organization_id`,`id`);
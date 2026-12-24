CREATE TABLE `order_line_location` (
	`organization_id` text NOT NULL,
	`line_id` integer NOT NULL,
	`location_id` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `line_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`line_id`) REFERENCES `order_line`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`location_id`) REFERENCES `stock_location`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_line_location_location` ON `order_line_location` (`organization_id`,`location_id`);--> statement-breakpoint
CREATE TABLE `stock_movement_location` (
	`organization_id` text NOT NULL,
	`movement_id` integer NOT NULL,
	`location_id` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `movement_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`movement_id`) REFERENCES `stock_movement`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`location_id`) REFERENCES `stock_location`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_movement_location_location` ON `stock_movement_location` (`organization_id`,`location_id`);--> statement-breakpoint
CREATE TABLE `stock_location` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`engineer_id` integer,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_location_organization_id` ON `stock_location` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `stock_location_engineer` ON `stock_location` (`organization_id`,`engineer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_line_organization_id` ON `order_line` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `stock_movement_organization_id` ON `stock_movement` (`organization_id`,`id`);
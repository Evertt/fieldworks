CREATE TABLE `depot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `depot_organization_id` ON `depot` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `depot_organization_name` ON `depot` (`organization_id`,lower("name"));--> statement-breakpoint
CREATE TABLE `trip_depot` (
	`organization_id` text NOT NULL,
	`trip_id` integer NOT NULL,
	`side` text NOT NULL,
	`depot_id` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `trip_id`, `side`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`trip_id`) REFERENCES `trip`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`depot_id`) REFERENCES `depot`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `trip_depot_base` ON `trip_depot` (`organization_id`,`depot_id`);
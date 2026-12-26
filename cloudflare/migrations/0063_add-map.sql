CREATE TABLE `engineer_position` (
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`shares` integer NOT NULL,
	`latitude` real,
	`longitude` real,
	`at` integer,
	PRIMARY KEY(`organization_id`, `engineer_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `customer_site` ADD `latitude` real;--> statement-breakpoint
ALTER TABLE `customer_site` ADD `longitude` real;
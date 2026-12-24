CREATE TABLE `location_document` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`location_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`object_key` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`filename` text NOT NULL,
	`user_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`,`location_id`) REFERENCES `equipment_location`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `location_document_organization_location` ON `location_document` (`organization_id`,`location_id`);--> statement-breakpoint
CREATE INDEX `location_document_user` ON `location_document` (`user_id`);--> statement-breakpoint
ALTER TABLE `equipment_location` ADD `building` text;
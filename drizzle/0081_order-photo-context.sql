CREATE TABLE `order_photo_unit` (
	`organization_id` text NOT NULL,
	`photo_id` integer PRIMARY KEY NOT NULL,
	`order_id` integer NOT NULL,
	`equipment_id` integer NOT NULL,
	`site_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`,`photo_id`) REFERENCES `order_photo`(`organization_id`,`order_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`,`equipment_id`) REFERENCES `order_unit`(`organization_id`,`order_id`,`equipment_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`site_id`) REFERENCES `customer_site`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_photo_unit_photo` ON `order_photo_unit` (`organization_id`,`photo_id`);--> statement-breakpoint
CREATE INDEX `order_photo_unit_source` ON `order_photo_unit` (`organization_id`,`order_id`,`photo_id`);--> statement-breakpoint
CREATE INDEX `order_photo_unit_unit` ON `order_photo_unit` (`organization_id`,`order_id`,`equipment_id`);--> statement-breakpoint
CREATE INDEX `order_photo_unit_site` ON `order_photo_unit` (`organization_id`,`site_id`);--> statement-breakpoint
CREATE TABLE `checklist_photo` (
	`organization_id` text NOT NULL,
	`photo_id` integer PRIMARY KEY NOT NULL,
	`point_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`photo_id`) REFERENCES `order_photo_unit`(`organization_id`,`photo_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`point_id`) REFERENCES `checklist_result`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `checklist_photo_point` ON `checklist_photo` (`organization_id`,`point_id`);--> statement-breakpoint
CREATE INDEX `checklist_photo_photo` ON `checklist_photo` (`organization_id`,`photo_id`);--> statement-breakpoint
ALTER TABLE `order_photo` ADD `scope` text DEFAULT 'order' NOT NULL;--> statement-breakpoint
ALTER TABLE `order_photo` ADD `phase` text;--> statement-breakpoint
ALTER TABLE `order_photo` ADD `caption` text;--> statement-breakpoint
CREATE UNIQUE INDEX `order_photo_order_id` ON `order_photo` (`organization_id`,`order_id`,`id`);
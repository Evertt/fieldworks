CREATE TABLE `order_correction` (
	`organization_id` text NOT NULL,
	`order_id` integer PRIMARY KEY NOT NULL,
	`base` text NOT NULL,
	`revision` text NOT NULL,
	`actor` text NOT NULL,
	`proposal` text NOT NULL,
	`requested_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_correction_organization_order` ON `order_correction` (`organization_id`,`order_id`);
CREATE TABLE `order_approval` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`operation` text NOT NULL,
	`actor` text NOT NULL,
	`intent` text NOT NULL,
	`revision` text NOT NULL,
	`signed` integer NOT NULL,
	`document` text NOT NULL,
	`accepted_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_approval_organization_order` ON `order_approval` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_approval_organization_operation` ON `order_approval` (`organization_id`,`operation`);
CREATE TABLE `order_colleague` (
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`engineer_id` integer NOT NULL,
	PRIMARY KEY(`order_id`, `engineer_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_colleague_organization_order` ON `order_colleague` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_colleague_engineer` ON `order_colleague` (`organization_id`,`engineer_id`,`order_id`);
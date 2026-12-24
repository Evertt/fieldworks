CREATE TABLE `customer_manager` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`customer_id` integer NOT NULL,
	`member_id` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`member_id`) REFERENCES `member`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customer_manager_customer` ON `customer_manager` (`organization_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `customer_manager_member` ON `customer_manager` (`organization_id`,`member_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `member_tenant_key` ON `member` (`organization_id`,`id`);
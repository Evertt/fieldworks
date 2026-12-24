CREATE TABLE `quotation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`number` text NOT NULL,
	`version` integer NOT NULL,
	`customer_id` integer NOT NULL,
	`recipient` text NOT NULL,
	`title` text NOT NULL,
	`expires` text NOT NULL,
	`state` text NOT NULL,
	`lines` text NOT NULL,
	`discount` integer NOT NULL,
	`selected` text NOT NULL,
	`signer` text,
	`signature` text,
	`decided_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`order_id` integer,
	`order_organization_id` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "quotation_order_tenant" CHECK("quotation"."order_organization_id" is null or "quotation"."order_organization_id" = "quotation"."organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quotation_number_version` ON `quotation` (`organization_id`,`number`,`version`);--> statement-breakpoint
CREATE INDEX `quotation_customer` ON `quotation` (`organization_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `quotation_order` ON `quotation` (`order_organization_id`,`order_id`);--> statement-breakpoint
ALTER TABLE `order_type_setting` ADD `self_plan` integer DEFAULT false NOT NULL;
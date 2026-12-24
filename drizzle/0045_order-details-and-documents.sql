CREATE TABLE `order_document` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`title` text NOT NULL,
	`customer_visible` integer DEFAULT false NOT NULL,
	`object_key` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`filename` text NOT NULL,
	`user_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_document_order` ON `order_document` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_document_user` ON `order_document` (`user_id`);--> statement-breakpoint
CREATE TABLE `order_site` (
	`organization_id` text NOT NULL,
	`order_id` integer PRIMARY KEY NOT NULL,
	`customer_id` integer NOT NULL,
	`site_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`,`order_id`) REFERENCES `order`(`customer_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`,`site_id`) REFERENCES `customer_site`(`customer_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_site_order` ON `order_site` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_site_customer_order` ON `order_site` (`customer_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_site_customer_site` ON `order_site` (`customer_id`,`site_id`);--> statement-breakpoint
ALTER TABLE `customer` ADD `mobile` text;--> statement-breakpoint
ALTER TABLE `customer` ADD `remarks` text;--> statement-breakpoint
ALTER TABLE `customer` ADD `external_id` text;--> statement-breakpoint
ALTER TABLE `customer` ADD `maintenance_contract` text;--> statement-breakpoint
ALTER TABLE `customer` ADD `standard_minutes` integer;--> statement-breakpoint
ALTER TABLE `customer` ADD `products_without_tax` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `equipment` ADD `asset_number` text;--> statement-breakpoint
ALTER TABLE `equipment` ADD `description` text;--> statement-breakpoint
ALTER TABLE `equipment` ADD `produced_on` text;--> statement-breakpoint
ALTER TABLE `equipment` ADD `replacement_months` integer;--> statement-breakpoint
ALTER TABLE `equipment` ADD `standard_hours` text;--> statement-breakpoint
ALTER TABLE `equipment` ADD `price` integer;--> statement-breakpoint
ALTER TABLE `equipment` ADD `kind` text;--> statement-breakpoint
ALTER TABLE `order` ADD `scheduled_until` integer;--> statement-breakpoint
ALTER TABLE `order` ADD `customer_reference` text;--> statement-breakpoint
ALTER TABLE `order` ADD `purchase_number` text;--> statement-breakpoint
ALTER TABLE `order` ADD `contact_name` text;--> statement-breakpoint
ALTER TABLE `order` ADD `contact_phone` text;--> statement-breakpoint
ALTER TABLE `order` ADD `contact_email` text;--> statement-breakpoint
ALTER TABLE `order` ADD `planning_remarks` text;--> statement-breakpoint
ALTER TABLE `order` ADD `customer_remarks` text;--> statement-breakpoint
ALTER TABLE `order` ADD `external_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `order_organization_external_id` ON `order` (`organization_id`,`external_id`);
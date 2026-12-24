CREATE TABLE `material_supplier` (
	`organization_id` text NOT NULL,
	`material_id` integer NOT NULL,
	`supplier_id` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `material_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`material_id`) REFERENCES `material`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`supplier_id`) REFERENCES `supplier`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `material_supplier_supplier` ON `material_supplier` (`organization_id`,`supplier_id`);--> statement-breakpoint
CREATE TABLE `purchase_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`purchase_order_id` integer NOT NULL,
	`material_id` integer NOT NULL,
	`quantity` real NOT NULL,
	`received` real DEFAULT 0 NOT NULL,
	`unit_cost` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`purchase_order_id`) REFERENCES `purchase_order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`material_id`) REFERENCES `material`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `purchase_line_order` ON `purchase_line` (`organization_id`,`purchase_order_id`);--> statement-breakpoint
CREATE INDEX `purchase_line_material` ON `purchase_line` (`organization_id`,`material_id`);--> statement-breakpoint
CREATE TABLE `purchase_order` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`number` text NOT NULL,
	`supplier_id` integer NOT NULL,
	`status` text NOT NULL,
	`expected_on` text,
	`reference` text,
	`remarks` text,
	`ordered_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`supplier_id`) REFERENCES `supplier`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_order_organization_id` ON `purchase_order` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_order_number` ON `purchase_order` (`organization_id`,`number`);--> statement-breakpoint
CREATE INDEX `purchase_order_status` ON `purchase_order` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `purchase_order_supplier` ON `purchase_order` (`organization_id`,`supplier_id`);--> statement-breakpoint
CREATE TABLE `supplier` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`contact_name` text,
	`email` text,
	`phone` text,
	`address` text,
	`postal_code` text,
	`city` text,
	`remarks` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_organization_id` ON `supplier` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_name` ON `supplier` (`organization_id`,`name`);
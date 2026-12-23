CREATE TABLE `partner_customer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`peer` text NOT NULL,
	`source` integer NOT NULL,
	`customer_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `partner_customer_local` ON `partner_customer` (`organization_id`,`customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `partner_customer_source` ON `partner_customer` (`organization_id`,`peer`,`source`);--> statement-breakpoint
CREATE TABLE `partner_share` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`partner_id` integer NOT NULL,
	`order_id` integer NOT NULL,
	`incoming` integer NOT NULL,
	`key` text NOT NULL,
	`path` text NOT NULL,
	`number` text NOT NULL,
	`message` text,
	`status` text NOT NULL,
	`day` text,
	`reason` text,
	`brief` text NOT NULL,
	`conflicts` text NOT NULL,
	`note` text,
	`result` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`,`partner_id`) REFERENCES `partnership`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `partner_share_order` ON `partner_share` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `partner_share_partner` ON `partner_share` (`organization_id`,`partner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `partner_share_key` ON `partner_share` (`organization_id`,`key`);--> statement-breakpoint
CREATE TABLE `partner_site` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`peer` text NOT NULL,
	`source` text NOT NULL,
	`site_id` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`site_id`) REFERENCES `customer_site`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `partner_site_local` ON `partner_site` (`organization_id`,`site_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `partner_site_source` ON `partner_site` (`organization_id`,`peer`,`source`);--> statement-breakpoint
CREATE TABLE `partnership` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`peer` text NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	`state` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partnership_organization_id` ON `partnership` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `partnership_key` ON `partnership` (`organization_id`,`key`);--> statement-breakpoint
CREATE INDEX `partnership_peer` ON `partnership` (`organization_id`,`peer`);
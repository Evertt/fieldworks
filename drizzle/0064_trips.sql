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
CREATE TABLE `trip` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`description` text NOT NULL,
	`required` integer NOT NULL,
	`stop_count` integer NOT NULL,
	`starts_at` integer,
	`ends_at` integer,
	`start_place` text,
	`end_place` text,
	`closed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trip_organization_id` ON `trip` (`organization_id`,`id`);--> statement-breakpoint
CREATE TABLE `trip_offer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`trip_id` integer NOT NULL,
	`engineer_id` integer NOT NULL,
	`availability` text,
	`accepted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`trip_id`) REFERENCES `trip`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trip_offer_worker` ON `trip_offer` (`organization_id`,`trip_id`,`engineer_id`);--> statement-breakpoint
CREATE INDEX `trip_offer_engineer` ON `trip_offer` (`organization_id`,`engineer_id`);--> statement-breakpoint
CREATE TABLE `trip_stop` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`trip_id` integer NOT NULL,
	`order_id` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`trip_id`) REFERENCES `trip`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trip_stop_sequence` ON `trip_stop` (`organization_id`,`trip_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `trip_stop_job` ON `trip_stop` (`organization_id`,`trip_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `trip_stop_order` ON `trip_stop` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `member_tenant_key` ON `member` (`organization_id`,`id`);
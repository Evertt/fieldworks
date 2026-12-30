CREATE TABLE `order_time_return` (
	`organization_id` text NOT NULL,
	`entry_id` integer PRIMARY KEY NOT NULL,
	`depot_id` integer,
	`depot_organization_id` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`entry_id`) REFERENCES `order_time`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`depot_organization_id`,`depot_id`) REFERENCES `depot`(`organization_id`,`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "order_time_return_depot_tenant" CHECK("order_time_return"."depot_organization_id" is null or "order_time_return"."depot_organization_id" = "order_time_return"."organization_id")
);
--> statement-breakpoint
CREATE INDEX `order_time_return_entry` ON `order_time_return` (`organization_id`,`entry_id`);--> statement-breakpoint
CREATE INDEX `order_time_return_depot` ON `order_time_return` (`depot_organization_id`,`depot_id`);--> statement-breakpoint
CREATE TABLE `workforce_journey` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`day` text NOT NULL,
	`entry_id` integer,
	`entry_organization_id` text,
	`leg` text NOT NULL,
	`minutes` integer,
	`distance` integer,
	`started_at` integer,
	`ended_at` integer,
	`source` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entry_organization_id`,`entry_id`) REFERENCES `order_time`(`organization_id`,`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "workforce_journey_entry_tenant" CHECK("workforce_journey"."entry_organization_id" is null or "workforce_journey"."entry_organization_id" = "workforce_journey"."organization_id")
);
--> statement-breakpoint
CREATE INDEX `workforce_journey_entry` ON `workforce_journey` (`entry_organization_id`,`entry_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workforce_journey_leg` ON `workforce_journey` (`organization_id`,`engineer_id`,`entry_id`,`leg`);
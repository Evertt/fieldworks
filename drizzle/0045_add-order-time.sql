CREATE TABLE `order_time` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`engineer_id` integer,
	`worker_name` text NOT NULL,
	`day` text NOT NULL,
	`work_start` text,
	`work_end` text,
	`break_minutes` integer DEFAULT 0 NOT NULL,
	`work_minutes` integer DEFAULT 0 NOT NULL,
	`travel_to_minutes` integer DEFAULT 0 NOT NULL,
	`travel_back_minutes` integer DEFAULT 0 NOT NULL,
	`distance_to` integer DEFAULT 0 NOT NULL,
	`distance_back` integer DEFAULT 0 NOT NULL,
	`extra_minutes` integer DEFAULT 0 NOT NULL,
	`extra_description` text,
	`extra_unforeseen` integer DEFAULT false NOT NULL,
	`correction_minutes` integer DEFAULT 0 NOT NULL,
	`corrected_by` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`corrected_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_time_order` ON `order_time` (`organization_id`,`order_id`,`day`);--> statement-breakpoint
CREATE INDEX `order_time_engineer` ON `order_time` (`organization_id`,`engineer_id`,`day`);--> statement-breakpoint
CREATE INDEX `order_time_corrected_by` ON `order_time` (`corrected_by`);
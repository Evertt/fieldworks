CREATE TABLE `automation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`enabled` integer NOT NULL,
	`trigger` text NOT NULL,
	`order_status` text,
	`status_id` integer,
	`date_field` text,
	`days` integer DEFAULT 0 NOT NULL,
	`only_type` text,
	`only_priority` text,
	`to_customer` integer NOT NULL,
	`to_reporter` integer NOT NULL,
	`to_engineers` integer NOT NULL,
	`address` text,
	`subject` text,
	`body` text,
	`set_status_id` integer,
	`alert` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`status_id`) REFERENCES `progress_status`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`,`set_status_id`) REFERENCES `progress_status`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automation_organization_id` ON `automation` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `automation_status` ON `automation` (`organization_id`,`status_id`);--> statement-breakpoint
CREATE INDEX `automation_set_status` ON `automation` (`organization_id`,`set_status_id`);--> statement-breakpoint
CREATE TABLE `automation_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`automation_id` integer NOT NULL,
	`order_id` integer NOT NULL,
	`key` text NOT NULL,
	`note` text,
	`state` text NOT NULL,
	`problem` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`automation_id`) REFERENCES `automation`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automation_run_key` ON `automation_run` (`organization_id`,`automation_id`,`order_id`,`key`);--> statement-breakpoint
CREATE INDEX `automation_run_order` ON `automation_run` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `automation_run_state` ON `automation_run` (`organization_id`,`state`);--> statement-breakpoint
CREATE TABLE `order_progress` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`order_id` integer NOT NULL,
	`status_id` integer NOT NULL,
	`note` text,
	`user_id` text,
	`user_name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`status_id`) REFERENCES `progress_status`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_progress_order` ON `order_progress` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_progress_status` ON `order_progress` (`organization_id`,`status_id`);--> statement-breakpoint
CREATE INDEX `order_progress_user` ON `order_progress` (`user_id`);--> statement-breakpoint
CREATE TABLE `progress_status` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`tone` text NOT NULL,
	`position` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`engineers` integer NOT NULL,
	`customers` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `progress_status_organization_id` ON `progress_status` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `progress_status_position` ON `progress_status` (`organization_id`,`position`);
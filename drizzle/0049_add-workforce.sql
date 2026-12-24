CREATE TABLE `workforce_absence` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`type_id` integer,
	`start` text NOT NULL,
	`end` text,
	`minutes` integer,
	`paid` integer NOT NULL,
	`state` text NOT NULL,
	`reason` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`,`type_id`) REFERENCES `workforce_option`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workforce_absence_worker` ON `workforce_absence` (`organization_id`,`engineer_id`,`start`);--> statement-breakpoint
CREATE INDEX `workforce_absence_type` ON `workforce_absence` (`organization_id`,`type_id`);--> statement-breakpoint
CREATE TABLE `workforce_contract` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`year` integer NOT NULL,
	`weekly` integer NOT NULL,
	`allowance` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workforce_contract_year` ON `workforce_contract` (`organization_id`,`engineer_id`,`year`);--> statement-breakpoint
CREATE TABLE `workforce_option` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`leave` integer NOT NULL,
	`paid` integer DEFAULT false NOT NULL,
	`approval` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workforce_option_organization_id` ON `workforce_option` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `workforce_option_name` ON `workforce_option` (`organization_id`,`name`);--> statement-breakpoint
CREATE TABLE `workforce_time` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`project_id` integer,
	`day` text NOT NULL,
	`start` text,
	`end` text,
	`minutes` integer NOT NULL,
	`travel` integer NOT NULL,
	`distance` integer NOT NULL,
	`description` text,
	`revision` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`,`project_id`) REFERENCES `workforce_option`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workforce_time_worker` ON `workforce_time` (`organization_id`,`engineer_id`,`day`);--> statement-breakpoint
CREATE INDEX `workforce_time_project` ON `workforce_time` (`organization_id`,`project_id`);
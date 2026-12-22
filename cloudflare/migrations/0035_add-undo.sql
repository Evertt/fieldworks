CREATE TABLE `deletion` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` integer NOT NULL,
	`subject_label` text NOT NULL,
	`entry_id` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`kept_until` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deletion_organization_id` ON `deletion` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `deletion_kept` ON `deletion` (`organization_id`,`kept_until`);--> statement-breakpoint
CREATE TABLE `deletion_row` (
	`organization_id` text NOT NULL,
	`deletion_id` integer NOT NULL,
	`position` integer NOT NULL,
	`table_name` text NOT NULL,
	`cleared` integer NOT NULL,
	`values` text NOT NULL,
	PRIMARY KEY(`organization_id`, `deletion_id`, `position`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`deletion_id`) REFERENCES `deletion`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `deletion_row_table` ON `deletion_row` (`organization_id`,`table_name`);--> statement-breakpoint
CREATE TABLE `undo_step` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` integer NOT NULL,
	`subject_label` text NOT NULL,
	`entry_id` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`token` text NOT NULL,
	`operation` text NOT NULL,
	`user_id` text NOT NULL,
	`state` text NOT NULL,
	`modules` text NOT NULL,
	`deletion_id` integer,
	`expires_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`deletion_id`) REFERENCES `deletion`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `undo_step_deletion` ON `undo_step` (`organization_id`,`deletion_id`);--> statement-breakpoint
CREATE INDEX `undo_step_token` ON `undo_step` (`organization_id`,`token`);--> statement-breakpoint
CREATE INDEX `undo_step_user` ON `undo_step` (`user_id`);--> statement-breakpoint
ALTER TABLE `activity` ADD `undone_at` integer;
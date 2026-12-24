ALTER TABLE `automation` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `automation_run` ADD `snapshot` text;
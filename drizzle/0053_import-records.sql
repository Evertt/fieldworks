CREATE TABLE `import_record` (
	`organization_id` text NOT NULL,
	`source` text NOT NULL,
	`target` text NOT NULL,
	`locator` text NOT NULL,
	`source_hash` text NOT NULL,
	`target_hash` text NOT NULL,
	PRIMARY KEY(`organization_id`, `source`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_record_target` ON `import_record` (`organization_id`,`target`,`locator`);
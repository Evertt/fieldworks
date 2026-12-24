CREATE TABLE `annual_budget` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`customer_id` integer,
	`year` integer NOT NULL,
	`amount` integer,
	`maintenance` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `annual_budget_customer_year` ON `annual_budget` (`organization_id`,`customer_id`,`year`);--> statement-breakpoint
CREATE UNIQUE INDEX `annual_budget_year` ON `annual_budget` (`organization_id`,`year`) WHERE "annual_budget"."customer_id" is null;--> statement-breakpoint
ALTER TABLE `equipment` ADD `replace_on` text;
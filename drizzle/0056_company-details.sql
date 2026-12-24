CREATE TABLE `company_details` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`address` text,
	`phone` text,
	`email` text,
	`website` text,
	`registration` text,
	`vat_number` text,
	`logo` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);

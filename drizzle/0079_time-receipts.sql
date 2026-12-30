CREATE TABLE `time_receipt` (
	`organization_id` text NOT NULL,
	`client_key` text NOT NULL,
	`user_id` text NOT NULL,
	`visit` text NOT NULL,
	`fingerprint` text NOT NULL,
	PRIMARY KEY(`organization_id`, `client_key`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `time_receipt_user` ON `time_receipt` (`user_id`);
CREATE TABLE `order_creation` (
	`organization_id` text NOT NULL,
	`client_key` text NOT NULL,
	`user_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`number` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`organization_id`, `client_key`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_creation_user` ON `order_creation` (`user_id`);
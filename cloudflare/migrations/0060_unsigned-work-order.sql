-- The customer's name and signature may be missing now, with the reason in their place. SQLite only
-- makes a column nullable by making its table anew; nothing refers to this one, and its key is the
-- order's, so there's no sequence to keep.
CREATE TABLE `__new_order_signoff` (
	`organization_id` text NOT NULL,
	`order_id` integer PRIMARY KEY NOT NULL,
	`signer_name` text,
	`signature` text,
	`unsigned_reason` text,
	`engineer_name` text,
	`engineer_signature` text,
	`user_id` text,
	`signed_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`,`order_id`) REFERENCES `order`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_order_signoff`("organization_id", "order_id", "signer_name", "signature", "engineer_name", "engineer_signature", "user_id", "signed_at") SELECT "organization_id", "order_id", "signer_name", "signature", "engineer_name", "engineer_signature", "user_id", "signed_at" FROM `order_signoff`;--> statement-breakpoint
DROP TABLE `order_signoff`;--> statement-breakpoint
ALTER TABLE `__new_order_signoff` RENAME TO `order_signoff`;--> statement-breakpoint
CREATE INDEX `order_signoff_organization_order` ON `order_signoff` (`organization_id`,`order_id`);--> statement-breakpoint
CREATE INDEX `order_signoff_user` ON `order_signoff` (`user_id`);

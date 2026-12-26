ALTER TABLE `equipment` ADD `old_qr_code` text;--> statement-breakpoint
CREATE INDEX `equipment_old_qr_code` ON `equipment` (`old_qr_code`);--> statement-breakpoint
ALTER TABLE `equipment_location` ADD `old_qr_code` text;--> statement-breakpoint
CREATE INDEX `equipment_location_old_qr_code` ON `equipment_location` (`old_qr_code`);
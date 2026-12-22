ALTER TABLE `energy_consumer` ADD `code` text;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `category` text DEFAULT 'process' NOT NULL;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `meter_id` text;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `protocol` text;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `medium` text DEFAULT 'electricity' NOT NULL;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `location` text;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `control` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `setpoint` real;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `setpoint_min` real;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `setpoint_max` real;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `setpoint_unit` text;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `on` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `energy_consumer` ADD `online` integer DEFAULT true NOT NULL;
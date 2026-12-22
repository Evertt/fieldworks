CREATE TABLE `transport_driver` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`engineer_id` integer NOT NULL,
	`certificate_until` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`engineer_id`) REFERENCES `engineer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_driver_organization_id` ON `transport_driver` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transport_driver_engineer` ON `transport_driver` (`organization_id`,`engineer_id`);--> statement-breakpoint
CREATE TABLE `transport_location` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`code` text NOT NULL,
	`zone` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_location_organization_id` ON `transport_location` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transport_location_code` ON `transport_location` (`organization_id`,`code`);--> statement-breakpoint
CREATE TABLE `transport_pallet` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`barcode` text NOT NULL,
	`customer_id` integer NOT NULL,
	`condition` text DEFAULT 'dry' NOT NULL,
	`weight_kg` integer NOT NULL,
	`colli` integer NOT NULL,
	`status` text DEFAULT 'announced' NOT NULL,
	`dock` text,
	`location_id` integer,
	`stored_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`location_id`) REFERENCES `transport_location`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_pallet_barcode` ON `transport_pallet` (`organization_id`,`barcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `transport_pallet_location` ON `transport_pallet` (`organization_id`,`location_id`);--> statement-breakpoint
CREATE INDEX `transport_pallet_customer` ON `transport_pallet` (`organization_id`,`customer_id`);--> statement-breakpoint
CREATE TABLE `transport_scan` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`at` integer NOT NULL,
	`user_name` text NOT NULL,
	`barcode` text NOT NULL,
	`from` text,
	`to` text,
	`outcome` text NOT NULL,
	`message` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `transport_scan_at` ON `transport_scan` (`organization_id`,`at`);--> statement-breakpoint
CREATE TABLE `transport_stop` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`trip_id` integer NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`address` text,
	`planned_at` integer NOT NULL,
	`pallets` integer NOT NULL,
	`arrived_at` integer,
	`pod_name` text,
	`pod_signature` text,
	`pod_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`trip_id`) REFERENCES `transport_trip`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_stop_position` ON `transport_stop` (`organization_id`,`trip_id`,`position`);--> statement-breakpoint
CREATE TABLE `transport_trip` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`number` text NOT NULL,
	`customer_id` integer NOT NULL,
	`reference` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`driver_id` integer,
	`vehicle_id` integer,
	`execution` text DEFAULT 'own' NOT NULL,
	`carrier` text,
	`pallets` integer NOT NULL,
	`condition` text DEFAULT 'dry' NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`loaded_km` integer DEFAULT 0 NOT NULL,
	`empty_km` integer DEFAULT 0 NOT NULL,
	`fuel_litres` integer DEFAULT 0 NOT NULL,
	`revenue_cents` integer DEFAULT 0 NOT NULL,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`customer_id`) REFERENCES `customer`(`organization_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`,`driver_id`) REFERENCES `transport_driver`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`,`vehicle_id`) REFERENCES `transport_vehicle`(`organization_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_trip_organization_id` ON `transport_trip` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transport_trip_number` ON `transport_trip` (`organization_id`,`number`);--> statement-breakpoint
CREATE INDEX `transport_trip_starts` ON `transport_trip` (`organization_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `transport_trip_customer` ON `transport_trip` (`organization_id`,`customer_id`);--> statement-breakpoint
CREATE INDEX `transport_trip_driver` ON `transport_trip` (`organization_id`,`driver_id`);--> statement-breakpoint
CREATE INDEX `transport_trip_vehicle` ON `transport_trip` (`organization_id`,`vehicle_id`);--> statement-breakpoint
CREATE TABLE `transport_vehicle` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` text NOT NULL,
	`plate` text NOT NULL,
	`model` text NOT NULL,
	`pallet_places` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transport_vehicle_organization_id` ON `transport_vehicle` (`organization_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transport_vehicle_plate` ON `transport_vehicle` (`organization_id`,`plate`);
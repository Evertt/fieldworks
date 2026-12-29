ALTER TABLE `order_time` ADD `outbound_allocation` text;--> statement-breakpoint
ALTER TABLE `charge_settings` ADD `company_travel` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `workforce_journey` ADD `company_key` text;--> statement-breakpoint
ALTER TABLE `workforce_journey` ADD `company_minutes` integer;--> statement-breakpoint
ALTER TABLE `workforce_journey` ADD `company_distance` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `workforce_journey_company` ON `workforce_journey` (`organization_id`,`engineer_id`,`company_key`);
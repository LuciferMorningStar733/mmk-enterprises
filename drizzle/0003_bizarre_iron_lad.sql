ALTER TABLE `inventory` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `product_records` ADD `revision` text DEFAULT 'base' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `actor_hash` text;--> statement-breakpoint
CREATE INDEX `sessions_expiry_idx` ON `sessions` (`expires`);--> statement-breakpoint
ALTER TABLE `store_settings` ADD `revision` text DEFAULT 'base' NOT NULL;--> statement-breakpoint
CREATE INDEX `limits_expiry_idx` ON `limits` (`expires`);
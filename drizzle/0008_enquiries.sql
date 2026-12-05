CREATE TABLE IF NOT EXISTS `enquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text NOT NULL,
	`notes` text NOT NULL DEFAULT '',
	`items` text NOT NULL,
	`status` text NOT NULL DEFAULT 'new',
	`quote_id` text NOT NULL DEFAULT '',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `enquiries_created_idx` ON `enquiries` (`created_at`);

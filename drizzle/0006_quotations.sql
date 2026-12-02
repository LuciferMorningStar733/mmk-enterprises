CREATE TABLE `quotations` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_number` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`revision` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`project_name` text DEFAULT '' NOT NULL,
	`valid_until` text DEFAULT '' NOT NULL,
	`data` text NOT NULL,
	`total_paise` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quotations_quote_number_unique` ON `quotations` (`quote_number`);
--> statement-breakpoint
CREATE INDEX `quotations_updated_idx` ON `quotations` (`updated_at`);

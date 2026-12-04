CREATE TABLE IF NOT EXISTS `media_blobs` (
	`key` text PRIMARY KEY NOT NULL,
	`content_type` text NOT NULL,
	`data_base64` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`created_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `media_blobs_created_idx` ON `media_blobs` (`created_at`);

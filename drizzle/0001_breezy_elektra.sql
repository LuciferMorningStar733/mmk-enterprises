CREATE TABLE `inventory` (
	`id` integer PRIMARY KEY NOT NULL,
	`available` integer NOT NULL,
	CONSTRAINT "inventory_nonnegative" CHECK("inventory"."available" >= 0)
);

CREATE TABLE `item_examples` (
	`id` integer PRIMARY KEY NOT NULL,
	`item_id` integer NOT NULL,
	`created_at` text NOT NULL,
	`removed_at` text,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_examples_live` ON `item_examples` (`item_id`) WHERE "item_examples"."removed_at" IS NULL;
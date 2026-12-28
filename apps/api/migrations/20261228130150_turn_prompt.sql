ALTER TABLE `turns` ADD `prompt` text;--> statement-breakpoint
ALTER TABLE `turns` ADD `prompt_omitted` integer DEFAULT 0 NOT NULL CONSTRAINT "turns_prompt_omitted" CHECK("prompt_omitted" IN (0, 1) AND ("prompt_omitted" = 0 OR "prompt" IS NULL));

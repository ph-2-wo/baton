CREATE TABLE `data_versions` (
	`resource` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	CONSTRAINT "data_versions_version" CHECK("data_versions"."version" >= 1)
);

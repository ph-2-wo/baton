CREATE TABLE sessions (
  id          TEXT    PRIMARY KEY,
  "workspace"  TEXT    NOT NULL,
  turn        INTEGER NOT NULL DEFAULT 0 CHECK (turn >= 0),
  created_at  TEXT    NOT NULL
, last_turn_at TEXT, `agent` text CONSTRAINT "sessions_agent" CHECK("agent" IS NULL OR length("agent") > 0), `place` text CONSTRAINT "sessions_place" CHECK("place" IS NULL OR length("place") > 0));
--> statement-breakpoint
CREATE TABLE turns (
  session_id              TEXT    NOT NULL REFERENCES sessions(id),
  turn                    INTEGER NOT NULL CHECK (turn >= 1),
  started_at              TEXT,
  PRIMARY KEY (session_id, turn)
);
--> statement-breakpoint
CREATE TABLE cards (
  session_id  TEXT    NOT NULL REFERENCES sessions(id),
  card_id     INTEGER NOT NULL CHECK (card_id >= 1),
  body        TEXT    NOT NULL CHECK (json_valid(body)),
  PRIMARY KEY (session_id, card_id)
);
--> statement-breakpoint
CREATE TABLE "terms" (
  id                  INTEGER PRIMARY KEY,
  term                TEXT NOT NULL CHECK (length(term) > 0),
  body                TEXT NOT NULL CHECK (length(body) > 0),
  session_id          TEXT NOT NULL REFERENCES sessions(id),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  deleted_at          TEXT,
  deleted_by          TEXT CHECK (deleted_by IN ('user', 'agent')),
  deleted_session_id  TEXT REFERENCES sessions(id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  CHECK (deleted_session_id IS NULL OR deleted_by = 'user')
);
--> statement-breakpoint
CREATE TABLE comment_templates (
  id          INTEGER PRIMARY KEY,
  body        TEXT NOT NULL CHECK (length(body) > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
--> statement-breakpoint
CREATE TABLE "items" (
	`id` integer PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`seq` integer NOT NULL,
	`title` text NOT NULL,
	`question` text,
	`ok_forecast` text,
	`need_forecast` text,
	`on_ok` text,
	`on_ng` text,
	`type` text,
	`replaces_id` integer,
	`created_at` text NOT NULL,
	`created_turn` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`replaces_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "items_item_kind" CHECK("item_kind" IN ('action', 'request')),
	CONSTRAINT "items_seq" CHECK("seq" >= 1),
	CONSTRAINT "items_title" CHECK(length("title") > 0),
	CONSTRAINT "items_question" CHECK("question" IS NULL OR length("question") > 0),
	CONSTRAINT "items_ok_forecast" CHECK("ok_forecast" IN ('high', 'mid', 'low')),
	CONSTRAINT "items_need_forecast" CHECK("need_forecast" IN ('high', 'mid', 'low')),
	CONSTRAINT "items_on_ok" CHECK(length("on_ok") > 0),
	CONSTRAINT "items_on_ng" CHECK(length("on_ng") > 0),
	CONSTRAINT "items_type" CHECK("type" IN ('work', 'report')),
	CONSTRAINT "items_action_columns" CHECK("item_kind" <> 'action' OR ("ok_forecast" IS NOT NULL AND "need_forecast" IS NOT NULL AND "on_ok" IS NOT NULL AND "on_ng" IS NOT NULL AND "type" IS NULL)),
	CONSTRAINT "items_request_columns" CHECK("item_kind" <> 'request' OR ("ok_forecast" IS NULL AND "need_forecast" IS NULL AND "on_ok" IS NULL AND "on_ng" IS NULL AND "type" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "item_choices" (
	`session_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`key` text NOT NULL,
	`idx` integer NOT NULL,
	`label` text NOT NULL,
	`kind` text NOT NULL,
	`reason` text,
	`recommended` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`item_id`, `key`),
	FOREIGN KEY (`item_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "item_choices_key" CHECK(length("key") > 0),
	CONSTRAINT "item_choices_idx" CHECK("idx" >= 0),
	CONSTRAINT "item_choices_label" CHECK(length("label") > 0),
	CONSTRAINT "item_choices_reason" CHECK("reason" IN ('rejected', 'sent_back', 'unneeded')),
	CONSTRAINT "item_choices_recommended" CHECK("recommended" IN (0, 1)),
	CONSTRAINT "item_choices_kind" CHECK(("item_kind" = 'action' AND "kind" IN ('approved', 'withdrawn')) OR ("item_kind" = 'request' AND "kind" IN ('completed', 'withdrawn'))),
	CONSTRAINT "item_choices_withdrawn" CHECK(("kind" = 'withdrawn') = ("reason" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "item_cards" (
	`session_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`idx` integer NOT NULL,
	`key` text NOT NULL,
	`card_id` integer NOT NULL,
	PRIMARY KEY(`item_id`, `idx`),
	FOREIGN KEY (`item_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`,`card_id`) REFERENCES `cards`(`session_id`,`card_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "item_cards_idx" CHECK("idx" >= 0),
	CONSTRAINT "item_cards_key" CHECK(length("key") > 0)
);
--> statement-breakpoint
CREATE TABLE "item_decisions" (
	`session_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`idx` integer NOT NULL,
	`actor` text NOT NULL,
	`choice_key` text,
	`kind` text,
	`reason` text,
	`note` text,
	`decided_at` text NOT NULL,
	`decided_turn` integer NOT NULL,
	`read_turn` integer,
	PRIMARY KEY(`item_id`, `idx`),
	FOREIGN KEY (`item_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`,`choice_key`) REFERENCES "item_choices"(`item_id`,`key`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "item_decisions_idx" CHECK("idx" >= 0),
	CONSTRAINT "item_decisions_actor" CHECK("actor" IN ('user', 'agent')),
	CONSTRAINT "item_decisions_reason" CHECK("reason" IN ('rejected', 'sent_back', 'unneeded')),
	CONSTRAINT "item_decisions_note" CHECK("note" IS NULL OR length("note") > 0),
	CONSTRAINT "item_decisions_kind" CHECK("kind" IS NULL OR ("item_kind" = 'action' AND "kind" IN ('approved', 'partially_approved', 'withdrawn', 'deferred')) OR ("item_kind" = 'request' AND "kind" IN ('completed', 'withdrawn'))),
	CONSTRAINT "item_decisions_withdrawn" CHECK(("kind" IS 'withdrawn') = ("reason" IS NOT NULL)),
	CONSTRAINT "item_decisions_partially_approved" CHECK("kind" IS NOT 'partially_approved' OR "note" IS NOT NULL),
	CONSTRAINT "item_decisions_agent" CHECK("actor" <> 'agent' OR ("kind" IS NOT NULL AND "read_turn" IS NOT NULL)),
	CONSTRAINT "item_decisions_action_user" CHECK("item_kind" <> 'action' OR "actor" <> 'user' OR (("choice_key" IS NULL) = ("kind" IS NULL) AND "kind" IS NOT 'partially_approved' AND "kind" IS NOT 'deferred')),
	CONSTRAINT "item_decisions_action_agent" CHECK("item_kind" <> 'action' OR "actor" <> 'agent' OR "choice_key" IS NULL),
	CONSTRAINT "item_decisions_request_choice" CHECK("item_kind" <> 'request' OR "choice_key" IS NULL OR ("actor" = 'user' AND "kind" IS NOT NULL)),
	CONSTRAINT "item_decisions_request_withdrawn" CHECK("item_kind" <> 'request' OR "actor" <> 'user' OR "kind" IS NOT 'withdrawn' OR "choice_key" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "item_comments" (
	`session_id` text NOT NULL,
	`comment_id` integer NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`card_id` integer,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	`read_turn` integer,
	PRIMARY KEY(`session_id`, `comment_id`),
	FOREIGN KEY (`item_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`,`card_id`) REFERENCES "item_cards"(`item_id`,`card_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "item_comments_comment_id" CHECK("comment_id" >= 1),
	CONSTRAINT "item_comments_text" CHECK(length("text") > 0)
);
--> statement-breakpoint
CREATE TABLE "pending_item_keys" (
	`session_id` text NOT NULL,
	`item_kind` text NOT NULL,
	`item_id` integer NOT NULL,
	PRIMARY KEY(`session_id`, `item_kind`, `item_id`),
	FOREIGN KEY (`item_id`,`session_id`,`item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE "deferrals" (
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`title` text NOT NULL,
	`revisit_when` text NOT NULL,
	`from_item_id` integer,
	`from_item_kind` text DEFAULT 'action' NOT NULL,
	`created_at` text NOT NULL,
	`created_turn` integer NOT NULL,
	PRIMARY KEY(`session_id`, `seq`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_item_id`,`session_id`,`from_item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "deferrals_seq" CHECK("seq" >= 1),
	CONSTRAINT "deferrals_title" CHECK(length("title") > 0),
	CONSTRAINT "deferrals_revisit_when" CHECK(length("revisit_when") > 0),
	CONSTRAINT "deferrals_from_item_kind" CHECK("from_item_kind" = 'action')
);
--> statement-breakpoint
CREATE TABLE "deferral_decisions" (
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`kind` text NOT NULL,
	`reason` text,
	`resumed_item_id` integer,
	`resumed_item_kind` text DEFAULT 'action' NOT NULL,
	`note` text,
	`decided_at` text NOT NULL,
	`decided_turn` integer NOT NULL,
	PRIMARY KEY(`session_id`, `seq`),
	FOREIGN KEY (`session_id`,`seq`) REFERENCES "deferrals"(`session_id`,`seq`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resumed_item_id`,`session_id`,`resumed_item_kind`) REFERENCES "items"(`id`,`session_id`,`item_kind`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "deferral_decisions_kind" CHECK("kind" IN ('resumed', 'withdrawn')),
	CONSTRAINT "deferral_decisions_reason" CHECK("reason" IN ('rejected', 'sent_back', 'unneeded')),
	CONSTRAINT "deferral_decisions_resumed_item_kind" CHECK("resumed_item_kind" = 'action'),
	CONSTRAINT "deferral_decisions_withdrawn" CHECK(("kind" = 'withdrawn') = ("reason" IS NOT NULL)),
	CONSTRAINT "deferral_decisions_resumed" CHECK(("kind" = 'resumed') = ("resumed_item_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE VIEW `current_item_decisions` AS SELECT d.* FROM item_decisions d
  WHERE d.idx = (SELECT MAX(x.idx) FROM item_decisions x
                 WHERE x.item_id = d.item_id);
--> statement-breakpoint
CREATE VIEW `pending_items` AS SELECT i.* FROM items i LEFT JOIN current_item_decisions d ON d.item_id = i.id WHERE d.kind IS NULL;
--> statement-breakpoint
CREATE VIEW `pending_deferrals` AS SELECT f.* FROM deferrals f LEFT JOIN deferral_decisions d USING (session_id, seq) WHERE d.seq IS NULL;
--> statement-breakpoint
CREATE INDEX turns_session_started_at ON turns (session_id, started_at);
--> statement-breakpoint
CREATE INDEX sessions_last_turn_at ON sessions (last_turn_at);
--> statement-breakpoint
CREATE INDEX terms_term ON terms (term, id);
--> statement-breakpoint
CREATE UNIQUE INDEX `items_replaces_id` ON "items" (`replaces_id`) WHERE "replaces_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `items_session_kind_seq` ON "items" (`session_id`,`item_kind`,`seq`);
--> statement-breakpoint
CREATE UNIQUE INDEX `items_id_session_kind` ON "items" (`id`,`session_id`,`item_kind`);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_choices_item_idx` ON "item_choices" (`item_id`,`idx`);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_cards_item_key` ON "item_cards" (`item_id`,`key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_cards_item_card_id` ON "item_cards" (`item_id`,`card_id`);
--> statement-breakpoint
CREATE INDEX `item_decisions_session` ON "item_decisions" (`session_id`);
--> statement-breakpoint
CREATE TRIGGER items_seq_taken BEFORE INSERT ON items
WHEN EXISTS (SELECT 1 FROM items WHERE session_id = NEW.session_id AND seq = NEW.seq)
BEGIN
  SELECT RAISE(ABORT, 'items_seq_taken: seq is already used in the session');
END;

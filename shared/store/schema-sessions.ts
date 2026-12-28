import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable(
  "sessions",
  {
    // エージェントが決めるセッションの id（形は確かめない）
    id: text().primaryKey(),
    workspace: text().notNull(),
    turn: integer().notNull().default(0),
    // ISO 8601 UTC
    created_at: text().notNull(),
    last_turn_at: text(),
    // agent は、値の一覧を閉じない。
    agent: text(),
    place: text(),
  },
  (t) => [
    check("sessions_turn", sql`${t.turn} >= 0`),
    check("sessions_agent", sql`${t.agent} IS NULL OR length(${t.agent}) > 0`),
    check("sessions_place", sql`${t.place} IS NULL OR length(${t.place}) > 0`),
    index("sessions_last_turn_at").on(t.last_turn_at),
  ],
);

export const turns = sqliteTable(
  "turns",
  {
    session_id: text()
      .notNull()
      .references(() => sessions.id),
    turn: integer().notNull(),
    started_at: text(),
    prompt: text(),
    // 1 は、人が打っていない入力なので、本文を prompt に入れなかったことを表す。
    prompt_omitted: integer().notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.session_id, t.turn] }),
    check("turns_turn", sql`${t.turn} >= 1`),
    check(
      "turns_prompt_omitted",
      sql`${t.prompt_omitted} IN (0, 1) AND (${t.prompt_omitted} = 0 OR ${t.prompt} IS NULL)`,
    ),
    index("turns_session_started_at").on(t.session_id, t.started_at),
  ],
);

export const cards = sqliteTable(
  "cards",
  {
    session_id: text()
      .notNull()
      .references(() => sessions.id),
    card_id: integer().notNull(),
    body: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.session_id, t.card_id] }),
    check("cards_card_id", sql`${t.card_id} >= 1`),
    check("cards_body", sql`json_valid(${t.body})`),
  ],
);

export const commentTemplates = sqliteTable(
  "comment_templates",
  {
    id: integer().primaryKey(),
    body: text().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    deleted_at: text(),
  },
  (t) => [check("comment_templates_body", sql`length(${t.body}) > 0`)],
);

// data_versions の行は消さない。
// 消すと version が 1 から振り直しになり、apps/ui/src/data.ts が前に返した ETag と重なる。
export const dataVersions = sqliteTable(
  "data_versions",
  {
    resource: text().primaryKey(),
    version: integer().notNull(),
  },
  (t) => [check("data_versions_version", sql`${t.version} >= 1`)],
);

export const terms = sqliteTable(
  "terms",
  {
    id: integer().primaryKey(),
    term: text().notNull(),
    // body は Markdown。
    body: text().notNull(),
    session_id: text()
      .notNull()
      .references(() => sessions.id),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    deleted_at: text(),
    deleted_by: text({ enum: ["user", "agent"] }),
    deleted_session_id: text().references(() => sessions.id),
  },
  (t) => [
    check("terms_term", sql`length(${t.term}) > 0`),
    check("terms_body", sql`length(${t.body}) > 0`),
    check("terms_deleted_by", sql`${t.deleted_by} IN ('user', 'agent')`),
    check(
      "terms_deleted",
      sql`(${t.deleted_at} IS NULL) = (${t.deleted_by} IS NULL)`,
    ),
    check(
      "terms_deleted_session",
      sql`${t.deleted_session_id} IS NULL OR ${t.deleted_by} = 'user'`,
    ),
    index("terms_term").on(t.term, t.id),
  ],
);

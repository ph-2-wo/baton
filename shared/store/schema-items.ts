import { type SQL, sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  foreignKey,
  integer,
  primaryKey,
  sqliteTable,
  sqliteView,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { REQUEST_TYPES } from "../model/actions";
import { LEVELS, REASONS } from "../model/limits";
import { cards, sessions } from "./schema-sessions";

export const oneOf = (col: AnySQLiteColumn, values: readonly string[]): SQL =>
  sql`${col} IN (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`;

const itemColumns = () => ({
  id: integer().primaryKey(),
  session_id: text()
    .notNull()
    .references(() => sessions.id),
  item_kind: text({ enum: ["action", "request"] }).notNull(),
  seq: integer().notNull(),
  title: text().notNull(),
  question: text(),
  ok_forecast: text({ enum: LEVELS }),
  need_forecast: text({ enum: LEVELS }),
  on_ok: text(),
  on_ng: text(),
  type: text({ enum: REQUEST_TYPES }),
  replaces_id: integer(),
  created_at: text().notNull(),
  created_turn: integer().notNull(),
});

// pending_items のビューも同じ列を持つので、列を itemColumns にまとめる。
export const items = sqliteTable("items", itemColumns(), (t) => [
  unique("items_session_kind_seq").on(t.session_id, t.item_kind, t.seq),
  // toItem の外部キーは id・session_id・item_kind を指し、SQLite は外部キーが指す列に UNIQUE 制約を求める。
  // id だけで UNIQUE なので、items_id_session_kind が新たに断る行は無い。
  unique("items_id_session_kind").on(t.id, t.session_id, t.item_kind),
  foreignKey({
    columns: [t.replaces_id, t.session_id, t.item_kind],
    foreignColumns: [t.id, t.session_id, t.item_kind],
  }),
  uniqueIndex("items_replaces_id")
    .on(t.replaces_id)
    .where(sql`${t.replaces_id} IS NOT NULL`),
  check("items_item_kind", sql`${t.item_kind} IN ('action', 'request')`),
  check("items_seq", sql`${t.seq} >= 1`),
  check("items_title", sql`length(${t.title}) > 0`),
  check(
    "items_question",
    sql`${t.question} IS NULL OR length(${t.question}) > 0`,
  ),
  check("items_ok_forecast", oneOf(t.ok_forecast, LEVELS)),
  check("items_need_forecast", oneOf(t.need_forecast, LEVELS)),
  check("items_on_ok", sql`length(${t.on_ok}) > 0`),
  check("items_on_ng", sql`length(${t.on_ng}) > 0`),
  check("items_type", oneOf(t.type, REQUEST_TYPES)),
  check(
    "items_action_columns",
    sql`${t.item_kind} <> 'action' OR (${t.ok_forecast} IS NOT NULL AND ${t.need_forecast} IS NOT NULL AND ${t.on_ok} IS NOT NULL AND ${t.on_ng} IS NOT NULL AND ${t.type} IS NULL)`,
  ),
  check(
    "items_request_columns",
    sql`${t.item_kind} <> 'request' OR (${t.ok_forecast} IS NULL AND ${t.need_forecast} IS NULL AND ${t.on_ok} IS NULL AND ${t.on_ng} IS NULL AND ${t.type} IS NOT NULL)`,
  ),
]);

// toItem を使う表が session_id と item_kind も持つのは、次に使うため。
// - item_kind を使う CHECK
// - item_cards から cards への外部キー
// - session_id から始まる index
export const toItem = (t: {
  item_id: AnySQLiteColumn;
  session_id: AnySQLiteColumn;
  item_kind: AnySQLiteColumn;
}) =>
  foreignKey({
    columns: [t.item_id, t.session_id, t.item_kind],
    foreignColumns: [items.id, items.session_id, items.item_kind],
  });

export const itemChoices = sqliteTable(
  "item_choices",
  {
    session_id: text().notNull(),
    item_kind: text().notNull(),
    item_id: integer().notNull(),
    key: text().notNull(),
    idx: integer().notNull(),
    label: text().notNull(),
    kind: text().notNull(),
    reason: text({ enum: REASONS }),
    recommended: integer().notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.item_id, t.key] }),
    unique("item_choices_item_idx").on(t.item_id, t.idx),
    toItem(t),
    check("item_choices_key", sql`length(${t.key}) > 0`),
    check("item_choices_idx", sql`${t.idx} >= 0`),
    check("item_choices_label", sql`length(${t.label}) > 0`),
    check("item_choices_reason", oneOf(t.reason, REASONS)),
    check("item_choices_recommended", sql`${t.recommended} IN (0, 1)`),
    check(
      "item_choices_kind",
      sql`(${t.item_kind} = 'action' AND ${t.kind} IN ('approved', 'withdrawn')) OR (${t.item_kind} = 'request' AND ${t.kind} IN ('completed', 'withdrawn'))`,
    ),
    check(
      "item_choices_withdrawn",
      sql`(${t.kind} = 'withdrawn') = (${t.reason} IS NOT NULL)`,
    ),
  ],
);

export const itemCards = sqliteTable(
  "item_cards",
  {
    session_id: text().notNull(),
    item_kind: text().notNull(),
    item_id: integer().notNull(),
    idx: integer().notNull(),
    key: text().notNull(),
    card_id: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.item_id, t.idx] }),
    unique("item_cards_item_key").on(t.item_id, t.key),
    unique("item_cards_item_card_id").on(t.item_id, t.card_id),
    toItem(t),
    foreignKey({
      columns: [t.session_id, t.card_id],
      foreignColumns: [cards.session_id, cards.card_id],
    }),
    check("item_cards_idx", sql`${t.idx} >= 0`),
    check("item_cards_key", sql`length(${t.key}) > 0`),
  ],
);

// comment_id は、session_id ごとに item_kind をまたいで振る番号。
export const itemComments = sqliteTable(
  "item_comments",
  {
    session_id: text().notNull(),
    comment_id: integer().notNull(),
    item_kind: text().notNull(),
    item_id: integer().notNull(),
    card_id: integer(),
    text: text().notNull(),
    created_at: text().notNull(),
    updated_at: text(),
    deleted_at: text(),
    read_turn: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.session_id, t.comment_id] }),
    toItem(t),
    foreignKey({
      columns: [t.item_id, t.card_id],
      foreignColumns: [itemCards.item_id, itemCards.card_id],
    }),
    check("item_comments_comment_id", sql`${t.comment_id} >= 1`),
    check("item_comments_text", sql`length(${t.text}) > 0`),
  ],
);

export const itemExamples = sqliteTable(
  "item_examples",
  {
    id: integer().primaryKey(),
    item_id: integer()
      .notNull()
      .references(() => items.id),
    created_at: text().notNull(),
    removed_at: text(),
  },
  (t) => [
    uniqueIndex("item_examples_live")
      .on(t.item_id)
      .where(sql`${t.removed_at} IS NULL`),
  ],
);

// pending_item_keys は、セッションの一覧で数えるために持ち、shared/store/history.ts の rebuildPendingKeys が作り直す。
// 主キーを session_id・item_kind から始めるのは、listSessions が session_id と item_kind で数えるため。
export const pendingItemKeys = sqliteTable(
  "pending_item_keys",
  {
    session_id: text().notNull(),
    item_kind: text().notNull(),
    item_id: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.session_id, t.item_kind, t.item_id] }),
    toItem(t),
  ],
);

// 本文の SQL は、migration の CREATE VIEW と同じ文字列で書く。
export const pendingItems = sqliteView("pending_items", itemColumns()).as(
  sql`SELECT i.* FROM items i LEFT JOIN current_item_decisions d ON d.item_id = i.id WHERE d.kind IS NULL`,
);

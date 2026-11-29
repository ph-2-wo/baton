import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  sqliteView,
  text,
} from "drizzle-orm/sqlite-core";
import { REASONS } from "../model/limits";
import { itemChoices, items, oneOf, toItem } from "./schema-items";
import { sessions } from "./schema-sessions";

// item_decisions は追記だけで持ち、item_id ごとに idx が最も大きい行を current_item_decisions で読む。
// 列は current_item_decisions と同じなので、関数で作る。
const itemDecisionColumns = () => ({
  session_id: text().notNull(),
  item_kind: text().notNull(),
  item_id: integer().notNull(),
  idx: integer().notNull(),
  actor: text({ enum: ["user", "agent"] }).notNull(),
  choice_key: text(),
  kind: text(),
  reason: text({ enum: REASONS }),
  note: text(),
  decided_at: text().notNull(),
  decided_turn: integer().notNull(),
  read_turn: integer(),
});

type DecisionColumn =
  | "item_kind"
  | "actor"
  | "choice_key"
  | "kind"
  | "reason"
  | "note"
  | "read_turn";

const decisionKindChecks = (t: Record<DecisionColumn, AnySQLiteColumn>) => [
  check(
    "item_decisions_kind",
    sql`${t.kind} IS NULL OR (${t.item_kind} = 'action' AND ${t.kind} IN ('approved', 'partially_approved', 'withdrawn', 'deferred')) OR (${t.item_kind} = 'request' AND ${t.kind} IN ('completed', 'withdrawn'))`,
  ),
  check(
    "item_decisions_withdrawn",
    sql`(${t.kind} IS 'withdrawn') = (${t.reason} IS NOT NULL)`,
  ),
  check(
    "item_decisions_partially_approved",
    sql`${t.kind} IS NOT 'partially_approved' OR ${t.note} IS NOT NULL`,
  ),
  check(
    "item_decisions_agent",
    sql`${t.actor} <> 'agent' OR (${t.kind} IS NOT NULL AND ${t.read_turn} IS NOT NULL)`,
  ),
  check(
    "item_decisions_action_user",
    sql`${t.item_kind} <> 'action' OR ${t.actor} <> 'user' OR ((${t.choice_key} IS NULL) = (${t.kind} IS NULL) AND ${t.kind} IS NOT 'partially_approved' AND ${t.kind} IS NOT 'deferred')`,
  ),
  check(
    "item_decisions_action_agent",
    sql`${t.item_kind} <> 'action' OR ${t.actor} <> 'agent' OR ${t.choice_key} IS NULL`,
  ),
  check(
    "item_decisions_request_choice",
    sql`${t.item_kind} <> 'request' OR ${t.choice_key} IS NULL OR (${t.actor} = 'user' AND ${t.kind} IS NOT NULL)`,
  ),
  check(
    "item_decisions_request_withdrawn",
    sql`${t.item_kind} <> 'request' OR ${t.actor} <> 'user' OR ${t.kind} IS NOT 'withdrawn' OR ${t.choice_key} IS NOT NULL`,
  ),
];

export const itemDecisions = sqliteTable(
  "item_decisions",
  itemDecisionColumns(),
  (t) => [
    primaryKey({ columns: [t.item_id, t.idx] }),
    toItem(t),
    foreignKey({
      columns: [t.item_id, t.choice_key],
      foreignColumns: [itemChoices.item_id, itemChoices.key],
    }),
    // startTurn が、session_id の read_turn が NULL の行を読んで read_turn を埋めるので、session_id に index を張る。
    index("item_decisions_session").on(t.session_id),
    check("item_decisions_idx", sql`${t.idx} >= 0`),
    check("item_decisions_actor", sql`${t.actor} IN ('user', 'agent')`),
    check("item_decisions_reason", oneOf(t.reason, REASONS)),
    check(
      "item_decisions_note",
      sql`${t.note} IS NULL OR length(${t.note}) > 0`,
    ),
    ...decisionKindChecks(t),
  ],
);

// from_item_id は、Action から移した deferrals の行では、移す前の items の行の id。
// 列は pending_deferrals と同じなので、関数で作る。
const deferralColumns = () => ({
  session_id: text()
    .notNull()
    .references(() => sessions.id),
  seq: integer().notNull(),
  title: text().notNull(),
  revisit_when: text().notNull(),
  from_item_id: integer(),
  from_item_kind: text().notNull().default("action"),
  created_at: text().notNull(),
  created_turn: integer().notNull(),
});

export const deferrals = sqliteTable("deferrals", deferralColumns(), (t) => [
  primaryKey({ columns: [t.session_id, t.seq] }),
  foreignKey({
    columns: [t.from_item_id, t.session_id, t.from_item_kind],
    foreignColumns: [items.id, items.session_id, items.item_kind],
  }),
  check("deferrals_seq", sql`${t.seq} >= 1`),
  check("deferrals_title", sql`length(${t.title}) > 0`),
  check("deferrals_revisit_when", sql`length(${t.revisit_when}) > 0`),
  check("deferrals_from_item_kind", sql`${t.from_item_kind} = 'action'`),
]);

export const deferralDecisions = sqliteTable(
  "deferral_decisions",
  {
    session_id: text().notNull(),
    seq: integer().notNull(),
    kind: text({ enum: ["resumed", "withdrawn"] }).notNull(),
    reason: text({ enum: REASONS }),
    resumed_item_id: integer(),
    resumed_item_kind: text().notNull().default("action"),
    note: text(),
    decided_at: text().notNull(),
    decided_turn: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.session_id, t.seq] }),
    foreignKey({
      columns: [t.session_id, t.seq],
      foreignColumns: [deferrals.session_id, deferrals.seq],
    }),
    foreignKey({
      columns: [t.resumed_item_id, t.session_id, t.resumed_item_kind],
      foreignColumns: [items.id, items.session_id, items.item_kind],
    }),
    check(
      "deferral_decisions_kind",
      sql`${t.kind} IN ('resumed', 'withdrawn')`,
    ),
    check("deferral_decisions_reason", oneOf(t.reason, REASONS)),
    check(
      "deferral_decisions_resumed_item_kind",
      sql`${t.resumed_item_kind} = 'action'`,
    ),
    check(
      "deferral_decisions_withdrawn",
      sql`(${t.kind} = 'withdrawn') = (${t.reason} IS NOT NULL)`,
    ),
    check(
      "deferral_decisions_resumed",
      sql`(${t.kind} = 'resumed') = (${t.resumed_item_id} IS NOT NULL)`,
    ),
  ],
);

// ビューの本文の SQL は、migration の CREATE VIEW と同じ文字列で書く。
export const currentItemDecisions = sqliteView(
  "current_item_decisions",
  itemDecisionColumns(),
).as(sql`SELECT d.* FROM item_decisions d
  WHERE d.idx = (SELECT MAX(x.idx) FROM item_decisions x
                 WHERE x.item_id = d.item_id)`);

export const pendingDeferrals = sqliteView(
  "pending_deferrals",
  deferralColumns(),
).as(
  sql`SELECT f.* FROM deferrals f LEFT JOIN deferral_decisions d USING (session_id, seq) WHERE d.seq IS NULL`,
);

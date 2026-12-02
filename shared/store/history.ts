// - item_decisions の actor = user の行は、apps/ui/src から呼ぶ chooseOnScreen・markRequestDone だけが入れる
// - actor = agent の行は、apps/api から呼ぶ関数が入れる。
//   - approve・withdraw・deferAction・completeUserRequest・withdrawUserRequest。
//   - replaces が指す行を取り下げる withdrawalOf。
// item_decisions に行を入れる INSERT の中での確かめ方は、shared/store/decision-rows.ts の nextIdx にある。
import { and, eq, exists, notInArray, sql } from "drizzle-orm";
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core";
import { rowsOf, sessionExists, type Db, type Result } from "./db";
import { orm, type Batched } from "./orm";
import {
  currentItemDecisions,
  items,
  pendingItemKeys,
  pendingItems,
} from "./schema";
import { bumpVersions } from "./versions";

const qb = new QueryBuilder();

// ITEM_TABLES と HISTORY は、shared/store/chains.ts と sentBackInARow が、再帰の WITH を使う生の SQL に埋める。
// なので、どれも固定の文字列にし、利用者の入力を入れない。
// 生の SQL の文が seq で items を引くときは、どれにも item_kind = ${itemKind} を付ける。
// id で引く所と JOIN する所は、id だけで 1 行に決まるので付けない。
const ITEM_TABLES = {
  items: "items",
  decisions: "item_decisions",
  current: "current_item_decisions",
  cardLinks: "item_cards",
  comments: "item_comments",
} as const;

export const HISTORY = {
  action: {
    ...ITEM_TABLES,
    itemKind: "'action'",
    notFound: "action_not_found",
  },
  request: {
    ...ITEM_TABLES,
    itemKind: "'request'",
    notFound: "user_request_not_found",
  },
} as const;
export type HistoryKind = keyof typeof HISTORY;

// listSessions は、ビューの pending_items でなく pending_item_keys から数える。
// なので、pending_items が変わる書き込みは、同じ batch の後ろに rebuildPendingKeys を足す。
// registerAction では、pendingCount の SELECT の前に足し、その SELECT を最後にする。
// 足し忘れは、expectSessionListInSyncWithSource で落ちる。
// test/helpers.ts の setup() が、agent・ui を通した GET 以外の呼び出しの後に走らせる。
export function rebuildPendingKeys(db: Db, sessionId: string): Batched[] {
  const o = orm(db);
  const k = pendingItemKeys;
  const source = qb
    .select({
      session_id: pendingItems.session_id,
      item_kind: pendingItems.item_kind,
      item_id: pendingItems.id,
    })
    .from(pendingItems)
    .where(eq(pendingItems.session_id, sessionId));
  const sourceIds = qb
    .select({ id: pendingItems.id })
    .from(pendingItems)
    .where(eq(pendingItems.session_id, sessionId));
  return [
    o
      .delete(k)
      .where(
        and(eq(k.session_id, sessionId), notInArray(k.item_id, sourceIds)),
      ),
    // INSERT … SELECT に ON CONFLICT を付けるときは、SQLite の構文の曖昧さを避けるため、SELECT に WHERE が要る。
    // 出典は SQLite の UPSERT の Parsing Ambiguity。
    o.insert(k).select(source).onConflictDoNothing(),
    bumpVersions(db, ["sessions"]),
  ];
}

type Current = {
  actor: "user" | "agent";
  kind: string | null;
  reason: string | null;
} | null;

const theItem = (kind: HistoryKind, sessionId: string, seq: number) =>
  and(
    eq(items.session_id, sessionId),
    eq(items.item_kind, kind),
    eq(items.seq, seq),
  );

function replacedBy() {
  const r = alias(items, "r");
  return qb
    .select({ x: sql`1` })
    .from(r)
    .where(eq(r.replaces_id, items.id));
}

export async function currentState(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
): Promise<"missing" | { current: Current; replaced: boolean }> {
  const d = currentItemDecisions;
  const row = await orm(db)
    .select({
      actor: d.actor,
      kind: d.kind,
      reason: d.reason,
      replaced: sql<number>`CASE WHEN ${exists(replacedBy())} THEN 1 ELSE 0 END`,
    })
    .from(items)
    .leftJoin(d, eq(d.item_id, items.id))
    .where(theItem(kind, sessionId, seq))
    .get();
  if (row === undefined) {
    return "missing";
  }
  return {
    current:
      row.actor === null
        ? null
        : { actor: row.actor, kind: row.kind, reason: row.reason },
    replaced: row.replaced === 1,
  };
}

export const isPending = (c: Current) => c?.kind == null;

export async function decidableState(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
): Promise<Result<Current>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const state = await currentState(db, kind, sessionId, seq);
  if (state === "missing") {
    return { ok: false, error: HISTORY[kind].notFound };
  }
  if (state.replaced) {
    return { ok: false, error: "already_decided" };
  }
  return { ok: true, value: state.current };
}

export async function itemExists(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
): Promise<boolean> {
  const row = await orm(db)
    .select({ x: sql`1` })
    .from(items)
    .where(theItem(kind, sessionId, seq))
    .get();
  return row !== undefined;
}

export async function sentBackInARow(
  db: Db,
  sessionId: string,
  seq: number,
  kind: HistoryKind = "action",
): Promise<number> {
  // 再帰の WITH はクエリビルダーで書けないので、生の SQL のまま。
  // replaces_id の行は外部キー制約で同じ session_id と item_kind に限られるので、再帰の側は id だけで JOIN する。
  const { items: itemsTable, current, itemKind } = HISTORY[kind];
  const rows = rowsOf<{ reason: string | null }>(
    await db.query({
      sql: `WITH RECURSIVE chain(id, prev, depth) AS (
         SELECT id, replaces_id, 0 FROM ${itemsTable} WHERE session_id = ? AND item_kind = ${itemKind} AND seq = ?
         UNION ALL
         SELECT a.id, a.replaces_id, c.depth + 1 FROM ${itemsTable} a
         JOIN chain c ON a.id = c.prev
       )
       SELECT d.reason FROM chain c LEFT JOIN ${current} d ON d.item_id = c.id
       ORDER BY c.depth`,
      params: [sessionId, seq],
    }),
  );
  let n = 0;
  for (const r of rows) {
    if (r.reason !== "sent_back") {
      break;
    }
    n++;
  }
  return n;
}

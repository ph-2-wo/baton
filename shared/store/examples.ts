import type { Action, ExampleKind, UserRequest } from "../model/actions";
import { EXAMPLE_LIMITS } from "../model/limits";
import type { ScreenExample } from "../model/responses";
import { and, asc, count, eq, isNull, sql, type SQL } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import { sessionExists, type Db, type Result } from "./db";
import { orm, statementOf } from "./orm";
import { loadActions } from "./read-actions";
import { loadUserRequests } from "./read-requests";
import { itemExamples, items, sessions } from "./schema";
import { oneSelection } from "./selection";
import { bumpVersions } from "./versions";

const e = itemExamples;
const qb = new QueryBuilder();

const kindOf = sql<ExampleKind>`coalesce(${items.type}, ${items.item_kind})`;

const exampleRows = (db: Db, where: SQL | undefined) =>
  orm(db)
    .select({
      id: e.id,
      kind: kindOf,
      session_id: items.session_id,
      workspace: sessions.workspace,
      seq: items.seq,
      title: items.title,
    })
    .from(e)
    .innerJoin(items, eq(items.id, e.item_id))
    .innerJoin(sessions, eq(sessions.id, items.session_id))
    .where(and(isNull(e.removed_at), where))
    .orderBy(asc(e.id));

export async function listExamples(db: Db): Promise<ScreenExample[]> {
  return exampleRows(db, undefined);
}

// 数の確かめと INSERT を 1 文で行うのは、同時に付けても上限を超えないようにするため。
// SQLite は、INSERT … SELECT に ON CONFLICT を付けるとき、SELECT に WHERE を求める（https://www.sqlite.org/lang_upsert.html の 2.2）。
async function insertExample(
  db: Db,
  itemId: number,
  now: string,
): Promise<Result<ScreenExample>> {
  const live = qb.select({ n: count() }).from(e).where(isNull(e.removed_at));
  const column = (c: { name: string }) => sql.identifier(c.name);
  await db.transaction([
    statementOf(
      sql`INSERT INTO ${e} (${column(e.item_id)}, ${column(e.created_at)})
         SELECT ${itemId}, ${now}
         WHERE ${live} < ${EXAMPLE_LIMITS.marked}
         ON CONFLICT DO NOTHING`,
    ),
    statementOf(bumpVersions(db, ["examples"])),
  ]);
  const [example] = await exampleRows(db, eq(e.item_id, itemId));
  return example
    ? { ok: true, value: example }
    : { ok: false, error: "too_many_examples" };
}

export async function markExample(
  db: Db,
  sessionId: string,
  kind: "action" | "request",
  seq: number,
  now: string,
): Promise<Result<ScreenExample>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const item = await orm(db)
    .select({ id: items.id })
    .from(items)
    .where(
      and(
        eq(items.session_id, sessionId),
        eq(items.item_kind, kind),
        eq(items.seq, seq),
      ),
    )
    .get();
  if (item === undefined) {
    return {
      ok: false,
      error: kind === "action" ? "action_not_found" : "user_request_not_found",
    };
  }
  return insertExample(db, item.id, now);
}

export async function removeExample(
  db: Db,
  sessionId: string,
  id: number,
  now: string,
): Promise<Result<{ removed_at: string }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const o = orm(db);
  const [removed] = await o.batch([
    o
      .update(e)
      .set({ removed_at: now })
      .where(and(eq(e.id, id), isNull(e.removed_at)))
      .returning({ id: e.id }),
    bumpVersions(db, ["examples"]),
  ]);
  return removed.length > 0
    ? { ok: true, value: { removed_at: now } }
    : { ok: false, error: "example_not_found" };
}

export async function restoreExample(
  db: Db,
  sessionId: string,
  id: number,
  now: string,
): Promise<Result<ScreenExample>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const removed = await orm(db)
    .select({ item_id: e.item_id })
    .from(e)
    .where(eq(e.id, id))
    .get();
  if (removed === undefined) {
    return { ok: false, error: "example_not_found" };
  }
  return insertExample(db, removed.item_id, now);
}

export type ExampleItem =
  ({ item_kind: "action" } & Action) | ({ item_kind: "request" } & UserRequest);

async function loadExample(
  db: Db,
  kind: ExampleKind,
  sessionId: string,
  seq: number,
): Promise<ExampleItem | undefined> {
  if (kind === "action") {
    const sel = oneSelection("action", sessionId, seq);
    const [a] = await loadActions(db, sessionId, sel, true);
    return a && { item_kind: "action", ...a };
  }
  const sel = oneSelection("request", sessionId, seq);
  const [q] = await loadUserRequests(db, sessionId, sel, true);
  return q && { item_kind: "request", ...q };
}

export async function pickExamples(
  db: Db,
  kind: ExampleKind,
): Promise<ExampleItem[]> {
  const picked = await orm(db)
    .select({ session_id: items.session_id, seq: items.seq })
    .from(e)
    .innerJoin(items, eq(items.id, e.item_id))
    .where(and(isNull(e.removed_at), eq(kindOf, kind)))
    .orderBy(sql`random()`)
    .limit(EXAMPLE_LIMITS.picked);
  const out: ExampleItem[] = [];
  for (const p of picked) {
    const x = await loadExample(db, kind, p.session_id, p.seq);
    if (x !== undefined) {
      out.push(x);
    }
  }
  return out;
}

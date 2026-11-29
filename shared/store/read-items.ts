import { and, asc, eq } from "drizzle-orm";
import type { ItemsResponse } from "../model/responses";
import { sessionExists, type Db, type Result } from "./db";
import { orm } from "./orm";
import { loadActionDetail } from "./read-actions";
import { loadUserRequestDetail } from "./read-requests";
import { items } from "./schema";

type ItemKind = "action" | "request";

async function loadOne(
  db: Db,
  sessionId: string,
  seq: number,
  kind: ItemKind,
): Promise<ItemsResponse["items"][number] | undefined> {
  if (kind === "action") {
    const a = await loadActionDetail(db, sessionId, seq);
    return a === undefined ? undefined : { item_kind: "action", ...a };
  }
  const q = await loadUserRequestDetail(db, sessionId, seq);
  return q === undefined ? undefined : { item_kind: "request", ...q };
}

async function loadAll(
  db: Db,
  sessionId: string,
  kinds: { seq: number; item_kind: ItemKind }[],
): Promise<ItemsResponse["items"]> {
  const out: ItemsResponse["items"] = [];
  for (const { seq, item_kind } of kinds) {
    const one = await loadOne(db, sessionId, seq, item_kind);
    if (one !== undefined) {
      out.push(one);
    }
  }
  return out;
}

export async function getItems(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<Result<ItemsResponse>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const kinds = await orm(db)
    .select({ seq: items.seq, item_kind: items.item_kind })
    .from(items)
    .where(and(eq(items.session_id, sessionId), eq(items.seq, seq)))
    .orderBy(asc(items.id))
    .all();
  const out = await loadAll(db, sessionId, kinds);
  return out.length > 0
    ? { ok: true, value: { items: out } }
    : { ok: false, error: "item_not_found" };
}

export async function getAllItems(
  db: Db,
  sessionId: string,
): Promise<Result<ItemsResponse>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const kinds = await orm(db)
    .select({ seq: items.seq, item_kind: items.item_kind })
    .from(items)
    .where(eq(items.session_id, sessionId))
    .orderBy(asc(items.seq), asc(items.id))
    .all();
  return {
    ok: true,
    value: { items: await loadAll(db, sessionId, kinds) },
  };
}

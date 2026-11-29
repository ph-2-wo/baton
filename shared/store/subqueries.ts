// batch は 1 つのトランザクションなので、ここの副問い合わせからも、同じ batch の前の Statement で入れた items の行が見える。
import { type SQL, and, eq, max, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import type { HistoryKind } from "./history";
import { deferrals, itemComments, items, sessions } from "./schema";

const qb = new QueryBuilder();

const ofKind = (kind: HistoryKind, sessionId: string) =>
  and(eq(items.session_id, sessionId), eq(items.item_kind, kind));

export const itemIdOf = (
  kind: HistoryKind,
  sessionId: string,
  seq: number | SQL<number>,
) =>
  sql<number>`(${qb
    .select({ id: items.id })
    .from(items)
    .where(and(ofKind(kind, sessionId), eq(items.seq, seq)))})`;

// lastItemId は、同じ batch の前の INSERT で items に行を入れた後にだけ使う。
export const lastItemId = (kind: HistoryKind, sessionId: string) =>
  itemIdOf(
    kind,
    sessionId,
    sql<number>`(${qb
      .select({ seq: max(items.seq) })
      .from(items)
      .where(ofKind(kind, sessionId))})`,
  );

// seq は種類によらず 1 本で振る。
export const nextSeq = (sessionId: string) =>
  sql<number>`(${qb
    .select({ seq: sql<number>`COALESCE(MAX(${items.seq}), 0) + 1` })
    .from(items)
    .where(eq(items.session_id, sessionId))})`;

export const currentTurn = (sessionId: string) =>
  sql<number>`(${qb
    .select({ turn: sessions.turn })
    .from(sessions)
    .where(eq(sessions.id, sessionId))})`;

export const nextCommentId = (sessionId: string) =>
  sql<number>`(${qb
    .select({
      id: sql<number>`COALESCE(MAX(${itemComments.comment_id}), 0) + 1`,
    })
    .from(itemComments)
    .where(eq(itemComments.session_id, sessionId))})`;

export const nextDeferralSeq = (sessionId: string) =>
  sql<number>`(${qb
    .select({ seq: sql<number>`COALESCE(MAX(${deferrals.seq}), 0) + 1` })
    .from(deferrals)
    .where(eq(deferrals.session_id, sessionId))})`;

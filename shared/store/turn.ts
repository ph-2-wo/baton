import { STALE_TURNS } from "../model/limits";
import type { TurnRequest } from "../model/requests";
import type { Inbox, TurnResponse } from "../model/responses";
import { and, asc, eq, isNull, max, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import { firstRow, type Db } from "./db";
import type { HistoryKind } from "./history";
import { inboxReads, markRead, readInbox } from "./inbox";
import { orm, resultOf, runBatch, type Orm } from "./orm";
import { notNull } from "./read-rows";
import { pendingDeferrals, pendingItems, sessions, turns } from "./schema";
import { currentTurn } from "./subqueries";

const qb = new QueryBuilder();

// batch は 1 つのトランザクションなので、markRead の前に置いた inboxReads が読む行と、markRead が埋める行は同じになる。
export async function startTurn(
  db: Db,
  sessionId: string,
  req: TurnRequest,
  now: string,
): Promise<TurnResponse> {
  const o = orm(db);
  const turn = bumpTurn(o, sessionId, req, now);
  const reads = pendingReads(o, sessionId);
  const inbox = inboxReads(o, sessionId);
  const results = await runBatch(o, [
    turn,
    ...beginTurn(o, sessionId, req),
    reads.pending,
    reads.requests,
    reads.deferrals,
    ...inbox,
    ...markRead(o, sessionId),
  ]);
  return turnResponse(
    firstRow(resultOf(results, turn)).turn,
    resultOf(results, reads.pending),
    resultOf(results, reads.requests).map((r) => ({
      ...r,
      type: notNull(r.type, "type"),
    })),
    resultOf(results, reads.deferrals),
    await readInbox(db, sessionId, inbox, results),
  );
}

// inboxReads の文を markRead の文より先に置くのは、markRead が read_turn を埋めた後だと、inboxReads が読む行が無くなるため。
export async function readInboxAtStop(
  db: Db,
  sessionId: string,
): Promise<Inbox> {
  const o = orm(db);
  const inbox = inboxReads(o, sessionId);
  const results = await runBatch(o, [...inbox, ...markRead(o, sessionId)]);
  return readInbox(db, sessionId, inbox, results);
}

// 条件つきの UPDATE 1 文なので、同じターンの Stop が並んで来ても、true を返すのは 1 つだけ。
export async function claimNudge(
  db: Db,
  sessionId: string,
  now: string,
): Promise<boolean> {
  const claimed = await orm(db)
    .update(turns)
    .set({ nudged_at: now })
    .where(
      and(
        eq(turns.session_id, sessionId),
        eq(turns.turn, currentTurn(sessionId)),
        isNull(turns.nudged_at),
      ),
    )
    .returning({ turn: turns.turn });
  return claimed.length > 0;
}

const bumpTurn = (o: Orm, sessionId: string, req: TurnRequest, now: string) =>
  o
    .insert(sessions)
    .values({
      id: sessionId,
      workspace: req.workspace,
      agent: req.agent ?? null,
      place: req.place ?? null,
      turn: 1,
      created_at: now,
    })
    .onConflictDoUpdate({
      target: sessions.id,
      set: {
        turn: sql`${sessions.turn} + 1`,
        agent: sql`COALESCE(${sessions.agent}, excluded.agent)`,
        place: sql`COALESCE(${sessions.place}, excluded.place)`,
      },
    })
    .returning({ turn: sessions.turn });

// beginTurn の文は、bumpTurn の文の後に置く。
function beginTurn(o: Orm, sessionId: string, req: TurnRequest) {
  const latest = qb
    .select({ at: max(turns.started_at) })
    .from(turns)
    .where(eq(turns.session_id, sessions.id));
  return [
    o.insert(turns).values({
      session_id: sessionId,
      turn: currentTurn(sessionId),
      started_at: req.ts ?? null,
    }),
    o
      .update(sessions)
      .set({ last_turn_at: sql`COALESCE((${latest}), ${sessions.created_at})` })
      .where(eq(sessions.id, sessionId)),
  ];
}

function pendingReads(o: Orm, sessionId: string) {
  const ofKind = (kind: HistoryKind) =>
    and(
      eq(pendingItems.session_id, sessionId),
      eq(pendingItems.item_kind, kind),
    );
  return {
    pending: o
      .select({
        seq: pendingItems.seq,
        created_turn: pendingItems.created_turn,
      })
      .from(pendingItems)
      .where(ofKind("action"))
      .orderBy(asc(pendingItems.seq)),
    requests: o
      .select({
        seq: pendingItems.seq,
        type: pendingItems.type,
        created_turn: pendingItems.created_turn,
      })
      .from(pendingItems)
      .where(ofKind("request"))
      .orderBy(asc(pendingItems.seq)),
    deferrals: o
      .select({ seq: pendingDeferrals.seq })
      .from(pendingDeferrals)
      .where(eq(pendingDeferrals.session_id, sessionId))
      .orderBy(asc(pendingDeferrals.seq)),
  };
}

function turnResponse(
  turn: number,
  pending: { seq: number; created_turn: number }[],
  requests: { seq: number; type: string; created_turn: number }[],
  deferrals: { seq: number }[],
  inbox: Inbox,
): TurnResponse {
  const stale = (rows: { seq: number; created_turn: number }[]) =>
    rows.filter((r) => turn - r.created_turn >= STALE_TURNS).map((r) => r.seq);
  return {
    turn,
    pending_seqs: pending.map((r) => r.seq),
    pending_request_seqs: requests.map((r) => r.seq),
    pending_report_seqs: requests
      .filter((r) => r.type === "report")
      .map((r) => r.seq),
    pending_deferral_seqs: deferrals.map((r) => r.seq),
    stale_turns: STALE_TURNS,
    stale_seqs: stale(pending),
    stale_request_seqs: stale(requests),
    inbox,
  };
}

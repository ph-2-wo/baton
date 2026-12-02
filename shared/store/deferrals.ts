import type { Deferral } from "../model/actions";
import type {
  DeferRequest,
  DeferralRegistration,
  WithdrawalRequest,
} from "../model/requests";
import { and, asc, eq, exists, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import {
  firstRow,
  isDeferralRefused,
  isPkConflict,
  isRefused,
  rowsOf,
  sessionExists,
  type Db,
  type Result,
  type Statement,
} from "./db";
import { HISTORY, decidableState, rebuildPendingKeys } from "./history";
import { insertAgentDecision, type AgentDecisionInsert } from "./decision-rows";
import { orm, resultOf, runBatch, statementOf } from "./orm";
import {
  deferralDecisions,
  deferrals,
  items,
  pendingDeferrals,
} from "./schema";
import { currentTurn, itemIdOf, nextDeferralSeq } from "./subqueries";
import { bumpVersions } from "./versions";

const qb = new QueryBuilder();

export async function deferralState(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<"missing" | "pending" | "decided"> {
  const row = await orm(db)
    .select({ decided: deferralDecisions.seq })
    .from(deferrals)
    .leftJoin(
      deferralDecisions,
      and(
        eq(deferralDecisions.session_id, deferrals.session_id),
        eq(deferralDecisions.seq, deferrals.seq),
      ),
    )
    .where(and(eq(deferrals.session_id, sessionId), eq(deferrals.seq, seq)))
    .get();
  if (row === undefined) {
    return "missing";
  }
  return row.decided === null ? "pending" : "decided";
}

export async function registerDeferral(
  db: Db,
  sessionId: string,
  req: DeferralRegistration,
  now: string,
): Promise<Result<number>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const o = orm(db);
  const insert = o
    .insert(deferrals)
    .values({
      session_id: sessionId,
      seq: nextDeferralSeq(sessionId),
      title: req.title,
      revisit_when: req.revisit_when,
      from_item_id: null,
      created_at: now,
      created_turn: currentTurn(sessionId),
    })
    .returning({ seq: deferrals.seq });
  for (let attempt = 0; ; attempt++) {
    try {
      const results = await runBatch(o, [
        insert,
        bumpVersions(db, [{ session: sessionId }]),
      ]);
      return { ok: true, value: firstRow(resultOf(results, insert)).seq };
    } catch (e) {
      if (attempt === 0 && isPkConflict(e, "deferrals")) {
        continue;
      }
      throw e;
    }
  }
}

export async function deferAction(
  db: Db,
  sessionId: string,
  seq: number,
  req: DeferRequest,
  now: string,
): Promise<Result<{ seq: number; decided_turn: number }>> {
  const state = await decidableState(db, "action", sessionId, seq);
  if (!state.ok) {
    return state;
  }
  const decision = insertAgentDecision(
    db,
    "action",
    sessionId,
    seq,
    "deferred",
    null,
    req.note ?? null,
    now,
    "not_replaced",
  );
  return writeDeferral(
    db,
    sessionId,
    decision,
    insertDeferralFrom(db, sessionId, seq, req, now),
  );
}

const openDeferralFrom = (sessionId: string, seq: number) =>
  exists(
    qb
      .select({ x: sql`1` })
      .from(pendingDeferrals)
      .where(
        and(
          eq(pendingDeferrals.session_id, sessionId),
          eq(pendingDeferrals.from_item_id, itemIdOf("action", sessionId, seq)),
        ),
      ),
  );

// SELECT の列は deferrals と同じ順に並べる（INSERT … SELECT は表の列の順に入る）。
function insertDeferralFrom(
  db: Db,
  sessionId: string,
  seq: number,
  req: DeferRequest,
  now: string,
) {
  const a = items;
  const open = openDeferralFrom(sessionId, seq);
  const copied = qb
    .select({
      session_id: sql<string>`${sessionId}`.as("session_id"),
      // seq の Action から移した deferrals の行に deferral_decisions の行が無いものがあれば、seq を NULL にする。
      // deferrals の seq の NOT NULL 制約で失敗させて、同じ batch の item_decisions の行ごと取り消すため。
      seq: sql<number>`CASE WHEN ${open} THEN NULL ELSE ${nextDeferralSeq(sessionId)} END`.as(
        "seq",
      ),
      title: a.title,
      revisit_when: sql<string>`${req.revisit_when}`.as("revisit_when"),
      from_item_id: a.id,
      from_item_kind: a.item_kind,
      created_at: sql<string>`${now}`.as("created_at"),
      created_turn: currentTurn(sessionId).as("created_turn"),
    })
    .from(a)
    .where(
      and(
        eq(a.session_id, sessionId),
        eq(a.item_kind, "action"),
        eq(a.seq, seq),
      ),
    );
  return orm(db)
    .insert(deferrals)
    .select(copied)
    .returning({ seq: deferrals.seq });
}

async function writeDeferral(
  db: Db,
  sessionId: string,
  decision: AgentDecisionInsert,
  insert: ReturnType<typeof insertDeferralFrom>,
): Promise<Result<{ seq: number; decided_turn: number }>> {
  for (let attempt = 0; ; attempt++) {
    try {
      const results = await runBatch(orm(db), [
        decision,
        insert,
        ...rebuildPendingKeys(db, sessionId),
        bumpVersions(db, [{ session: sessionId }]),
      ]);
      return {
        ok: true,
        value: {
          seq: firstRow(resultOf(results, insert)).seq,
          decided_turn: firstRow(resultOf(results, decision)).decided_turn,
        },
      };
    } catch (e) {
      if (isRefused(e, HISTORY.action.decisions)) {
        return { ok: false, error: "already_decided" };
      }
      if (isDeferralRefused(e)) {
        return { ok: false, error: "already_decided" };
      }
      if (attempt === 0 && isPkConflict(e, "deferrals")) {
        continue;
      }
      throw e;
    }
  }
}

export async function withdrawDeferral(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<Result<number>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const state = await deferralState(db, sessionId, seq);
  if (state === "missing") {
    return { ok: false, error: "deferral_not_found" };
  }
  if (state === "decided") {
    return { ok: false, error: "already_decided" };
  }
  try {
    const [inserted] = await db.transaction([
      insertWithdrawal(db, sessionId, seq, req, now),
      statementOf(bumpVersions(db, [{ session: sessionId }])),
    ]);
    const rows = rowsOf<{ decided_turn: number }>(inserted);
    return { ok: true, value: firstRow(rows).decided_turn };
  } catch (e) {
    if (isPkConflict(e, "deferral_decisions")) {
      return { ok: false, error: "already_decided" };
    }
    throw e;
  }
}

const insertWithdrawal = (
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Statement =>
  statementOf(
    orm(db)
      .insert(deferralDecisions)
      .values({
        session_id: sessionId,
        seq,
        kind: "withdrawn",
        reason: req.reason,
        resumed_item_id: null,
        note: req.note ?? null,
        decided_at: now,
        decided_turn: currentTurn(sessionId),
      })
      .returning({ decided_turn: deferralDecisions.decided_turn }),
  );

// セッションの有無は確かめないので、listPending の後に呼ぶ。
// items の seq を pendingDeferrals の seq と同じ列名で選ぶと片方が消えるので、from_action_seq にする。
export async function listPendingDeferrals(
  db: Db,
  sessionId: string,
): Promise<Deferral[]> {
  const f = pendingDeferrals;
  return orm(db)
    .select({
      seq: f.seq,
      title: f.title,
      revisit_when: f.revisit_when,
      from_action_seq: sql<number | null>`${items.seq}`.as("from_action_seq"),
      created_at: f.created_at,
      created_turn: f.created_turn,
    })
    .from(f)
    .leftJoin(items, eq(items.id, f.from_item_id))
    .where(eq(f.session_id, sessionId))
    .orderBy(asc(f.seq))
    .all();
}

import type {
  ApprovalRequest,
  CompletionRequest,
  WithdrawalRequest,
} from "../model/requests";
import { firstRow, isRefused, type Db, type Result } from "./db";
import {
  HISTORY,
  decidableState,
  rebuildPendingKeys,
  type HistoryKind,
} from "./history";
import { insertAgentDecision, type AgentDecisionInsert } from "./decision-rows";
import { orm, resultOf, runBatch } from "./orm";
import { bumpVersions } from "./versions";

async function decideAsAgent(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
  decision: AgentDecisionInsert,
): Promise<Result<number>> {
  const state = await decidableState(db, kind, sessionId, seq);
  if (!state.ok) {
    return state;
  }
  try {
    const results = await runBatch(orm(db), [
      decision,
      ...rebuildPendingKeys(db, sessionId),
      bumpVersions(db, [{ session: sessionId }]),
    ]);
    return {
      ok: true,
      value: firstRow(resultOf(results, decision)).decided_turn,
    };
  } catch (e) {
    // decidableState で確かめた後、batch を書くまでの間に、seq の行を replaces_id で指す行が入ったときに当たる。
    if (isRefused(e, HISTORY[kind].decisions)) {
      return { ok: false, error: "already_decided" };
    }
    throw e;
  }
}

export function approve(
  db: Db,
  sessionId: string,
  seq: number,
  req: ApprovalRequest,
  now: string,
): Promise<Result<number>> {
  const stmt = req.partial
    ? insertAgentDecision(
        db,
        "action",
        sessionId,
        seq,
        "partially_approved",
        null,
        req.note,
        now,
        "not_replaced",
      )
    : insertAgentDecision(
        db,
        "action",
        sessionId,
        seq,
        "approved",
        null,
        null,
        now,
        "not_replaced",
      );
  return decideAsAgent(db, "action", sessionId, seq, stmt);
}

export function withdraw(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<Result<number>> {
  const stmt = insertAgentDecision(
    db,
    "action",
    sessionId,
    seq,
    "withdrawn",
    req.reason,
    req.note ?? null,
    now,
    "not_replaced",
  );
  return decideAsAgent(db, "action", sessionId, seq, stmt);
}

export function completeUserRequest(
  db: Db,
  sessionId: string,
  seq: number,
  req: CompletionRequest,
  now: string,
): Promise<Result<number>> {
  const stmt = insertAgentDecision(
    db,
    "request",
    sessionId,
    seq,
    "completed",
    null,
    req.note ?? null,
    now,
    "not_replaced",
  );
  return decideAsAgent(db, "request", sessionId, seq, stmt);
}

export function withdrawUserRequest(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<Result<number>> {
  const stmt = insertAgentDecision(
    db,
    "request",
    sessionId,
    seq,
    "withdrawn",
    req.reason,
    req.note ?? null,
    now,
    "not_replaced",
  );
  return decideAsAgent(db, "request", sessionId, seq, stmt);
}

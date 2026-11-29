import type {
  DeferRequest,
  DeferralRegistration,
  WithdrawalRequest,
} from "../../../shared/model/requests";
import { failure } from "../../../shared/http";
import type { Db } from "../../../shared/store/db";
import {
  deferAction,
  registerDeferral,
  withdrawDeferral,
} from "../../../shared/store/deferrals";

export async function deferActionTo(
  db: Db,
  sessionId: string,
  seq: number,
  req: DeferRequest,
  now: string,
) {
  const r = await deferAction(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function createDeferral(
  db: Db,
  sessionId: string,
  req: DeferralRegistration,
  now: string,
): Promise<{ seq: number }> {
  const r = await registerDeferral(db, sessionId, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return { seq: r.value };
}

export async function withdrawDeferralOf(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<{ decided_turn: number }> {
  const r = await withdrawDeferral(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return { decided_turn: r.value };
}

import type {
  ApprovalRequest,
  RegisterRequest,
  WithdrawalRequest,
} from "../../../shared/model/requests";
import type { RegisterResponse } from "../../../shared/model/responses";
import { failure } from "../../../shared/http";
import type { Db } from "../../../shared/store/db";
import { approve, withdraw } from "../../../shared/store/agent-decisions";
import { sentBackInARow } from "../../../shared/store/history";
import { registerAction } from "../../../shared/store/register-action";
import type { ApiBindings } from "./bindings";
import { checkImages } from "./images";

export interface Decided {
  decided_turn: number;
  sent_back_in_a_row?: number;
}

export async function createAction(
  env: ApiBindings,
  sessionId: string,
  req: RegisterRequest,
  now: string,
): Promise<RegisterResponse> {
  await checkImages(env.MEDIA, sessionId, req.cards);
  const r = await registerAction(env.DB, sessionId, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function approveAction(
  db: Db,
  sessionId: string,
  seq: number,
  req: ApprovalRequest,
  now: string,
): Promise<Decided> {
  const r = await approve(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return { decided_turn: r.value };
}

export async function withdrawAction(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<Decided> {
  const r = await withdraw(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  if (req.reason !== "sent_back") {
    return { decided_turn: r.value };
  }
  return {
    decided_turn: r.value,
    sent_back_in_a_row: await sentBackInARow(db, sessionId, seq),
  };
}

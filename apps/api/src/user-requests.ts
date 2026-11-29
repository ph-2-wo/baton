import type {
  CompletionRequest,
  UserRequestRegistration,
  WithdrawalRequest,
} from "../../../shared/model/requests";
import type { RegisterResponse } from "../../../shared/model/responses";
import { failure } from "../../../shared/http";
import type { Db } from "../../../shared/store/db";
import {
  completeUserRequest,
  withdrawUserRequest,
} from "../../../shared/store/agent-decisions";
import { registerUserRequest } from "../../../shared/store/register-request";
import type { ApiBindings } from "./bindings";
import { checkImages } from "./images";

export async function createUserRequest(
  env: ApiBindings,
  sessionId: string,
  req: UserRequestRegistration,
  now: string,
): Promise<RegisterResponse> {
  await checkImages(env.MEDIA, sessionId, req.cards);
  const r = await registerUserRequest(env.DB, sessionId, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function completeRequest(
  db: Db,
  sessionId: string,
  seq: number,
  req: CompletionRequest,
  now: string,
): Promise<{ decided_turn: number }> {
  const r = await completeUserRequest(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return { decided_turn: r.value };
}

export async function withdrawRequest(
  db: Db,
  sessionId: string,
  seq: number,
  req: WithdrawalRequest,
  now: string,
): Promise<{ decided_turn: number }> {
  const r = await withdrawUserRequest(db, sessionId, seq, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return { decided_turn: r.value };
}

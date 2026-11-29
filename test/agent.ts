import { ApiError, failure } from "../shared/http";
import { imageKey, newImageId, type ImageBucket } from "../shared/image";
import {
  parseApprovalRequest,
  parseCompletionRequest,
  parseDeferRequest,
  parseDeferralRegistration,
  parseRegisterRequest,
  parseTermRequest,
  parseTurnRequest,
  parseUserRequestRegistration,
  parseWithdrawalRequest,
} from "../shared/model/parse";
import { termBodyRequestSchema } from "../shared/model/term-schema";
import { toParsed } from "../shared/model/validation";
import type { Db } from "../shared/store/db";
import { startTurn } from "../shared/store/turn";
import {
  approveAction,
  createAction,
  withdrawAction,
} from "../apps/api/src/actions";
import type { ApiBindings } from "../apps/api/src/bindings";
import {
  createDeferral,
  deferActionTo,
  withdrawDeferralOf,
} from "../apps/api/src/deferrals";
import { readAllItems, readItems } from "../apps/api/src/items";
import {
  addTerm,
  editTerm,
  readTerms,
  removeTerm,
  restoreTerm,
} from "../apps/api/src/terms";
import { readPending } from "../apps/api/src/turns";
import {
  completeRequest,
  createUserRequest,
  withdrawRequest,
} from "../apps/api/src/user-requests";
import { unwrap } from "../apps/api/src/mcp/args";
import { NOW, S } from "./constants";

export type Outcome =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: number; body: Record<string, unknown> };

// afterWrite は、written を通した関数を呼ぶたびに、その関数が ApiError で失敗したときも呼ぶ。
export function createAgent(
  db: Db,
  bucket: ImageBucket,
  afterWrite: (method: string, label: string) => Promise<void>,
) {
  const bindings = (uiUrl?: string): ApiBindings => ({
    DB: db,
    MEDIA: bucket,
    ...(uiUrl === undefined ? {} : { UI_URL: uiUrl }),
  });
  const outcome = async (run: () => Promise<object>): Promise<Outcome> => {
    try {
      return { ok: true, body: (await run()) as Record<string, unknown> };
    } catch (e) {
      if (e instanceof ApiError) {
        return { ok: false, status: e.status, body: { ...e.body } };
      }
      throw e;
    }
  };
  const written = async (label: string, run: () => Promise<object>) => {
    const out = await outcome(run);
    await afterWrite("write", label);
    return out;
  };
  // seq を種類ごとに振っていた頃のセッションは、同じ seq にアクションと依頼の 2 件があるので、item_kind で選ぶ。
  const one = (kind: "action" | "request", seq: number, session: string) =>
    outcome(async () => {
      const { items } = await readItems(db, session, seq);
      const found = items.find((i) => i.item_kind === kind);
      if (found === undefined) {
        throw failure({ ok: false, error: "item_not_found" });
      }
      const { item_kind: _kind, ...rest } = found;
      return rest;
    });
  return {
    turn: (body: unknown, session = S) =>
      written("turn", () =>
        startTurn(db, session, unwrap(parseTurnRequest(body ?? {})), NOW),
      ),
    register: (body: unknown, session = S) =>
      written("register", () =>
        createAction(
          bindings(),
          session,
          unwrap(parseRegisterRequest(body ?? {})),
          NOW,
        ),
      ),
    approve: (seq: number, body: unknown = {}, session = S) =>
      written("approve", () =>
        approveAction(
          db,
          session,
          seq,
          unwrap(parseApprovalRequest(body ?? {})),
          NOW,
        ),
      ),
    withdraw: (seq: number, body: unknown, session = S) =>
      written("withdraw", () =>
        withdrawAction(
          db,
          session,
          seq,
          unwrap(parseWithdrawalRequest(body ?? {})),
          NOW,
        ),
      ),
    defer: (seq: number, body: unknown, session = S) =>
      written("defer", () =>
        deferActionTo(
          db,
          session,
          seq,
          unwrap(parseDeferRequest(body ?? {})),
          NOW,
        ),
      ),
    registerDeferral: (body: unknown, session = S) =>
      written("deferral", () =>
        createDeferral(
          db,
          session,
          unwrap(parseDeferralRegistration(body ?? {})),
          NOW,
        ),
      ),
    withdrawDeferral: (seq: number, body: unknown, session = S) =>
      written("withdraw deferral", () =>
        withdrawDeferralOf(
          db,
          session,
          seq,
          unwrap(parseWithdrawalRequest(body ?? {})),
          NOW,
        ),
      ),
    registerRequest: (body: unknown, session = S) =>
      written("request", () =>
        createUserRequest(
          bindings(),
          session,
          unwrap(parseUserRequestRegistration(body ?? {})),
          NOW,
        ),
      ),
    complete: (seq: number, body: unknown, session = S) =>
      written("complete", () =>
        completeRequest(
          db,
          session,
          seq,
          unwrap(parseCompletionRequest(body ?? {})),
          NOW,
        ),
      ),
    withdrawRequest: (seq: number, body: unknown, session = S) =>
      written("withdraw request", () =>
        withdrawRequest(
          db,
          session,
          seq,
          unwrap(parseWithdrawalRequest(body ?? {})),
          NOW,
        ),
      ),
    pending: (opts: { bodies?: boolean; uiUrl?: string } = {}, session = S) =>
      outcome(() => readPending(db, session, opts.bodies === true, opts.uiUrl)),
    items: (seq: number, session = S) =>
      outcome(() => readItems(db, session, seq)),
    allItems: (session = S) => outcome(() => readAllItems(db, session)),
    action: (seq: number, session = S) => one("action", seq, session),
    request: (seq: number, session = S) => one("request", seq, session),
    terms: (session = S) => outcome(() => readTerms(db, session)),
    addTerm: (body: unknown, session = S) =>
      written("term", () =>
        addTerm(db, session, unwrap(parseTermRequest(body ?? {})), NOW),
      ),
    editTerm: (id: number, body: unknown, session = S) =>
      written("edit term", () =>
        editTerm(
          db,
          session,
          id,
          unwrap(toParsed(termBodyRequestSchema, body ?? {})),
          NOW,
        ),
      ),
    removeTerm: (id: number, session = S) =>
      written("remove term", () => removeTerm(db, session, id, NOW)),
    restoreTerm: (id: number, session = S) =>
      written("restore term", () => restoreTerm(db, session, id)),
  };
}

export async function uploadImage(
  bucket: ImageBucket,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  session = S,
) {
  const imageId = newImageId();
  await bucket.create(imageKey(session, imageId), bytes, contentType);
  return { image_id: imageId };
}

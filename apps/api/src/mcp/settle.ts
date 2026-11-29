import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { failure, invalid } from "../../../../shared/http";
import {
  parseApprovalRequest,
  parseCompletionRequest,
  parseDeferRequest,
  parseWithdrawalRequest,
} from "../../../../shared/model/parse";
import { NOT_OBJECT, strict } from "../../../../shared/model/validation";
import { approveAction, withdrawAction } from "../actions";
import { deferActionTo, withdrawDeferralOf } from "../deferrals";
import { readItems } from "../items";
import { completeRequest, withdrawRequest } from "../user-requests";
import { mySession, parseRef, parsed, unwrap, type ToolContext } from "./args";
import { itemNumber } from "./format";
import { realignNudge, textResult } from "./results";

const OUTCOMES = [
  "approved",
  "partially_approved",
  "withdrawn",
  "completed",
  "deferred",
] as const;
type Outcome = (typeof OUTCOMES)[number];

const schema = strict(
  {
    item: z.string({ error: "item must be a number such as N3 or D2" }),
    outcome: z.enum(OUTCOMES, {
      error: `outcome must be one of ${OUTCOMES.join(", ")}`,
    }),
    reason: z.unknown().optional(),
    note: z.unknown().optional(),
    revisit_when: z.unknown().optional(),
  },
  NOT_OBJECT,
);
type SettleArgs = z.infer<typeof schema>;

const FIELDS: Record<Outcome, readonly string[]> = {
  approved: [],
  partially_approved: ["note"],
  withdrawn: ["reason", "note"],
  completed: ["note"],
  deferred: ["revisit_when", "note"],
};

function rejectUnused(a: SettleArgs) {
  for (const key of ["reason", "note", "revisit_when"] as const) {
    if (a[key] !== undefined && !FIELDS[a.outcome].includes(key)) {
      throw invalid({
        field: key,
        message: `${key} is not accepted with outcome ${a.outcome}`,
      });
    }
  }
}

const KINDS: Record<Outcome, "action" | "request" | "any"> = {
  approved: "action",
  partially_approved: "action",
  deferred: "action",
  completed: "request",
  withdrawn: "any",
};

async function kindOfItem(
  ctx: ToolContext,
  sessionId: string,
  seq: number,
  o: Outcome,
) {
  const { items } = await readItems(ctx.env.DB, sessionId, seq);
  const [x] = items;
  if (x === undefined) {
    throw failure({ ok: false, error: "item_not_found" });
  }
  if (items.length > 1) {
    throw invalid({
      field: "item",
      message: `${itemNumber(seq)} is both an action and a request, so it is not clear which one to record. Nothing was recorded. Ask the user to answer on the screen.`,
    });
  }
  const want = KINDS[o];
  if (want !== "any" && want !== x.item_kind) {
    throw invalid({
      field: "outcome",
      message:
        x.item_kind === "action"
          ? `${itemNumber(seq)} is an action; outcome ${o} is for a request. Use approved, partially_approved, deferred or withdrawn`
          : `${itemNumber(seq)} is a request; outcome ${o} is for an action. Use completed or withdrawn`,
    });
  }
  return x.item_kind;
}

const noteOf = (a: SettleArgs) =>
  a.note === undefined ? {} : { note: a.note };

async function withdrawActionText(
  ctx: ToolContext,
  sessionId: string,
  seq: number,
  a: SettleArgs,
): Promise<string> {
  const req = unwrap(
    parseWithdrawalRequest({ reason: a.reason, ...noteOf(a) }),
  );
  const r = await withdrawAction(ctx.env.DB, sessionId, seq, req, ctx.now());
  const done = `${itemNumber(seq)} is recorded as withdrawn (${req.reason}, turn ${r.decided_turn}).`;
  const count = r.sent_back_in_a_row ?? 0;
  return count >= 2 ? `${done}\n${realignNudge(seq, count)}` : done;
}

async function settleAction(
  ctx: ToolContext,
  sessionId: string,
  seq: number,
  a: SettleArgs,
): Promise<string> {
  const n = itemNumber(seq);
  const db = ctx.env.DB;
  if (a.outcome === "deferred") {
    const req = unwrap(
      parseDeferRequest({ revisit_when: a.revisit_when, ...noteOf(a) }),
    );
    const r = await deferActionTo(db, sessionId, seq, req, ctx.now());
    return `${n} is moved to a deferral: D${r.seq} (turn ${r.decided_turn}).`;
  }
  if (a.outcome === "withdrawn") {
    return withdrawActionText(ctx, sessionId, seq, a);
  }
  const partial = a.outcome === "partially_approved";
  if (partial && a.note === undefined) {
    throw invalid({
      field: "note",
      message:
        "note is required with outcome partially_approved: write which part was approved and which was left out",
    });
  }
  const req = unwrap(
    parseApprovalRequest(partial ? { partial, ...noteOf(a) } : {}),
  );
  const r = await approveAction(db, sessionId, seq, req, ctx.now());
  return `${n} is recorded as ${partial ? "partially approved" : "approved"} (turn ${r.decided_turn}).`;
}

async function settleRequest(
  ctx: ToolContext,
  sessionId: string,
  seq: number,
  a: SettleArgs,
): Promise<string> {
  const db = ctx.env.DB;
  if (a.outcome === "withdrawn") {
    const req = unwrap(
      parseWithdrawalRequest({ reason: a.reason, ...noteOf(a) }),
    );
    const r = await withdrawRequest(db, sessionId, seq, req, ctx.now());
    return `${itemNumber(seq)} is recorded as withdrawn (${req.reason}, turn ${r.decided_turn}).`;
  }
  const req = unwrap(parseCompletionRequest(noteOf(a)));
  const r = await completeRequest(db, sessionId, seq, req, ctx.now());
  return `${itemNumber(seq)} is recorded as completed (turn ${r.decided_turn}).`;
}

async function settleDeferral(
  ctx: ToolContext,
  sessionId: string,
  seq: number,
  a: SettleArgs,
): Promise<string> {
  if (a.outcome !== "withdrawn") {
    throw invalid({
      field: "outcome",
      message: `D${seq} is a deferral and can only be withdrawn here; to bring it back, call action_create with resumes: ${seq}`,
    });
  }
  const req = unwrap(
    parseWithdrawalRequest({ reason: a.reason, ...noteOf(a) }),
  );
  const r = await withdrawDeferralOf(
    ctx.env.DB,
    sessionId,
    seq,
    req,
    ctx.now(),
  );
  return `D${seq} is recorded as withdrawn (${req.reason}, turn ${r.decided_turn}).`;
}

export async function itemSettle(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const a = parsed(schema, input);
  rejectUnused(a);
  const ref = parseRef(a.item);
  const sessionId = mySession(ctx);
  if (ref.kind === "deferral") {
    return textResult(`${await settleDeferral(ctx, sessionId, ref.seq, a)}\n`);
  }
  const kind = await kindOfItem(ctx, sessionId, ref.seq, a.outcome);
  const text =
    kind === "action"
      ? await settleAction(ctx, sessionId, ref.seq, a)
      : await settleRequest(ctx, sessionId, ref.seq, a);
  return textResult(`${text}\n`);
}

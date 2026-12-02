import type { Choice } from "../model/actions";
import { ACTION_CARD_LIMITS, PENDING_LIMITS } from "../model/limits";
import type { RegisterRequest } from "../model/requests";
import type { RegisterResponse } from "../model/responses";
import { and, count, eq } from "drizzle-orm";
import {
  firstRow,
  isPkConflict,
  sessionExists,
  type Db,
  type Failure,
  type Result,
} from "./db";
import { rebuildPendingKeys } from "./history";
import { cardWarning, type PlannedCard } from "./card-plan";
import { insertPlannedCards } from "./card-rows";
import { orm, resultOf, runBatch, type Orm } from "./orm";
import { deferralDecisions, items, pendingItems } from "./schema";
import { currentTurn, itemIdOf, lastItemId, nextSeq } from "./subqueries";
import { deferralState } from "./deferrals";
import {
  NOTHING_REPLACED,
  insertChoiceRows,
  previousRows,
  isReplacementRace,
  registered,
  replacementOf,
  withdrawalOf,
  writeRegistration,
  type Previous,
  type Registration,
  type Warning,
} from "./registration";
import { toChoice } from "./read-rows";
import { insertTerms, registeredResources, userDeletedNotices } from "./terms";
import { bumpVersions } from "./versions";

const pendingCount = (o: Orm, sessionId: string) =>
  o
    .select({ n: count() })
    .from(pendingItems)
    .where(
      and(
        eq(pendingItems.session_id, sessionId),
        eq(pendingItems.item_kind, "action"),
      ),
    );

const insertResumption = (
  o: Orm,
  sessionId: string,
  deferralSeq: number,
  now: string,
) =>
  o.insert(deferralDecisions).values({
    session_id: sessionId,
    seq: deferralSeq,
    kind: "resumed",
    reason: null,
    resumed_item_id: lastItemId("action", sessionId),
    note: null,
    decided_at: now,
    decided_turn: currentTurn(sessionId),
  });

// checkAction は PENDING_LIMITS.max と比べる pendingCount を batch の前に数えるので、同じセッションの登録は順に呼ぶ前提にする。
export async function registerAction(
  db: Db,
  sessionId: string,
  req: RegisterRequest,
  now: string,
): Promise<Result<RegisterResponse>> {
  const prev = await checkAction(db, sessionId, req);
  if (!prev.ok) {
    return prev;
  }
  const r: Registration<RegisterRequest, Choice> = {
    sessionId,
    req,
    now,
    withdraw: prev.value.withdraw,
    question: req.question ?? prev.value.question,
    choices: req.choices ?? prev.value.choices,
    userDeleted: await userDeletedNotices(db, req.terms),
  };
  return writeRegistration(
    db,
    "action",
    sessionId,
    req,
    prev.value.cards,
    (plan) => writeAction(db, r, plan),
    (e) => actionRefused(e, req),
  );
}

async function checkAction(
  db: Db,
  sessionId: string,
  req: RegisterRequest,
): Promise<Result<Previous<Choice>>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const prev = req.replaces
    ? await replacedAction(db, sessionId, req.replaces.seq)
    : NOTHING_REPLACED;
  if (!prev.ok) {
    return prev;
  }
  if (
    req.resumes !== undefined &&
    (await deferralState(db, sessionId, req.resumes)) !== "pending"
  ) {
    return { ok: false, error: "resumes_not_pending" };
  }
  if (
    !req.replaces &&
    ((await pendingCount(orm(db), sessionId).get())?.n ?? 0) >=
      PENDING_LIMITS.max
  ) {
    return { ok: false, error: "too_many_pending" };
  }
  return prev;
}

async function replacedAction(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<Result<Previous<Choice>>> {
  const replacement = await replacementOf(db, "action", sessionId, seq);
  if (!replacement.ok) {
    return replacement;
  }
  const prev = await previousRows(db, "action", sessionId, seq);
  return {
    ok: true,
    value: {
      ...replacement.value,
      cards: prev.cards,
      question: prev.item.question,
      choices: prev.choices.map(toChoice),
    },
  };
}

async function writeAction(
  db: Db,
  r: Registration<RegisterRequest, Choice>,
  plan: PlannedCard[],
): Promise<RegisterResponse> {
  const { sessionId, req, now } = r;
  const o = orm(db);
  const withdrawal =
    r.withdraw && req.replaces
      ? [withdrawalOf(db, "action", sessionId, req.replaces, now)]
      : [];
  const insert = insertActionRow(o, r);
  const counted = pendingCount(o, sessionId);
  const results = await runBatch(o, [
    ...withdrawal,
    insert,
    ...insertPlannedCards(db, "action", sessionId, plan),
    ...insertChoiceRows(db, "action", sessionId, r.choices),
    ...(req.resumes === undefined
      ? []
      : [insertResumption(o, sessionId, req.resumes, now)]),
    ...insertTerms(db, sessionId, req.terms, now),
    ...rebuildPendingKeys(db, sessionId),
    bumpVersions(db, registeredResources(sessionId, req.terms)),
    counted,
  ]);
  const { seq } = firstRow(resultOf(results, insert));
  const { n: pending } = firstRow(resultOf(results, counted));
  return registered(
    db,
    "action",
    r,
    seq,
    plan,
    actionWarning(pending, req.cards, plan),
  );
}

const insertActionRow = (
  o: Orm,
  { sessionId, req, now, question }: Registration<RegisterRequest, Choice>,
) =>
  o
    .insert(items)
    .values({
      session_id: sessionId,
      item_kind: "action",
      seq: nextSeq(sessionId),
      title: req.title,
      question,
      ok_forecast: req.ok_forecast,
      need_forecast: req.need_forecast,
      on_ok: req.on_ok,
      on_ng: req.on_ng,
      // req.replaces.seq の行が無ければ itemIdOf は NULL になるが、その行は replacementOf で確かめてあり、items の行は消さない。
      replaces_id: req.replaces
        ? itemIdOf("action", sessionId, req.replaces.seq)
        : null,
      created_at: now,
      created_turn: currentTurn(sessionId),
    })
    .returning({ seq: items.seq });

const actionWarning = (
  pending: number,
  cards: RegisterRequest["cards"],
  plan: PlannedCard[],
): Warning => ({
  ...(pending >= PENDING_LIMITS.warn ? { pending } : {}),
  ...cardWarning(cards, plan),
  ...(plan.length > ACTION_CARD_LIMITS.warn
    ? { action_cards: plan.length }
    : {}),
});

function actionRefused(e: unknown, req: RegisterRequest): Failure | undefined {
  if (req.replaces && isReplacementRace(e, "action")) {
    return { ok: false, error: "replaces_not_pending" };
  }
  // checkAction で確かめた後、batch を書くまでの間に、req.resumes の後回しに deferral_decisions の行が入ったときに当たる。
  if (req.resumes !== undefined && isPkConflict(e, "deferral_decisions")) {
    return { ok: false, error: "resumes_not_pending" };
  }
  return undefined;
}

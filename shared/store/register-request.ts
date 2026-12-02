import type { RequestChoice, RequestType } from "../model/actions";
import type { UserRequestRegistration } from "../model/requests";
import type { RegisterResponse } from "../model/responses";
import { firstRow, invalid, sessionExists, type Db, type Result } from "./db";
import { rebuildPendingKeys } from "./history";
import { cardWarning, type PlannedCard } from "./card-plan";
import { insertPlannedCards } from "./card-rows";
import { orm, resultOf, runBatch, type Orm } from "./orm";
import { items } from "./schema";
import { currentTurn, itemIdOf, nextSeq } from "./subqueries";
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
} from "./registration";
import { notNull, toRequestChoice } from "./read-rows";
import { insertTerms, registeredResources, userDeletedNotices } from "./terms";
import { bumpVersions } from "./versions";

export async function registerUserRequest(
  db: Db,
  sessionId: string,
  req: UserRequestRegistration,
  now: string,
): Promise<Result<RegisterResponse>> {
  const prev = await checkRequest(db, sessionId, req);
  if (!prev.ok) {
    return prev;
  }
  const type = req.type ?? prev.value.type;
  const choices = requestChoices(req, prev.value, type);
  if (!choices.ok) {
    return choices;
  }
  const r: RequestRegistration = {
    sessionId,
    req,
    now,
    withdraw: prev.value.withdraw,
    question: req.question ?? prev.value.question,
    type,
    choices: choices.value,
    userDeleted: await userDeletedNotices(db, req.terms),
  };
  return writeRegistration(
    db,
    "request",
    sessionId,
    req,
    prev.value.cards,
    (plan) => writeRequest(db, r, plan),
    (e) =>
      req.replaces && isReplacementRace(e, "request")
        ? { ok: false, error: "replaces_not_pending" }
        : undefined,
  );
}

function requestChoices(
  req: UserRequestRegistration,
  prev: Previous<RequestChoice>,
  type: RequestType,
): Result<RequestChoice[]> {
  const choices = req.choices === null ? [] : (req.choices ?? prev.choices);
  return type === "report" && choices.length === 0
    ? invalid(
        "choices",
        "choices is required for a report request; write 2 to 4 choices",
      )
    : { ok: true, value: choices };
}

type RequestRegistration = Registration<
  UserRequestRegistration,
  RequestChoice
> & { type: RequestType };

async function checkRequest(
  db: Db,
  sessionId: string,
  req: UserRequestRegistration,
): Promise<Result<Previous<RequestChoice> & { type: RequestType }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  if (!req.replaces) {
    return { ok: true, value: { ...NOTHING_REPLACED.value, type: "work" } };
  }
  return replacedRequest(db, sessionId, req.replaces.seq);
}

async function replacedRequest(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<Result<Previous<RequestChoice> & { type: RequestType }>> {
  const replacement = await replacementOf(db, "request", sessionId, seq);
  if (!replacement.ok) {
    return replacement;
  }
  const prev = await previousRows(db, "request", sessionId, seq);
  return {
    ok: true,
    value: {
      ...replacement.value,
      cards: prev.cards,
      question: prev.item.question,
      choices: prev.choices.map(toRequestChoice),
      type: notNull(prev.item.type, "type"),
    },
  };
}

async function writeRequest(
  db: Db,
  r: RequestRegistration,
  plan: PlannedCard[],
): Promise<RegisterResponse> {
  const { sessionId, req, now } = r;
  const withdrawal =
    r.withdraw && req.replaces
      ? [withdrawalOf(db, "request", sessionId, req.replaces, now)]
      : [];
  const insert = insertRequestRow(orm(db), r);
  const results = await runBatch(orm(db), [
    ...withdrawal,
    insert,
    ...insertPlannedCards(db, "request", sessionId, plan),
    ...insertChoiceRows(db, "request", sessionId, r.choices),
    ...insertTerms(db, sessionId, req.terms, now),
    ...rebuildPendingKeys(db, sessionId),
    bumpVersions(db, registeredResources(sessionId, req.terms)),
  ]);
  const { seq } = firstRow(resultOf(results, insert));
  return registered(db, "request", r, seq, plan, cardWarning(req.cards, plan));
}

const insertRequestRow = (
  o: Orm,
  { sessionId, req, now, question, type }: RequestRegistration,
) =>
  o
    .insert(items)
    .values({
      session_id: sessionId,
      item_kind: "request",
      seq: nextSeq(sessionId),
      title: req.title,
      type,
      question,
      // req.replaces.seq の行が無ければ itemIdOf は NULL になるが、その行は replacementOf で確かめてあり、items の行は消さない。
      replaces_id: req.replaces
        ? itemIdOf("request", sessionId, req.replaces.seq)
        : null,
      created_at: now,
      created_turn: currentTurn(sessionId),
    })
    .returning({ seq: items.seq });

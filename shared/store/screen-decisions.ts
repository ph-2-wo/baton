import { and, eq, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import {
  ACTION_DECISION_KINDS,
  type DecisionRow,
  type RequestDecisionRow,
} from "../model/actions";
import type { Reason } from "../model/limits";
import { firstRow, invalid, isRefused, type Db, type Result } from "./db";
import {
  HISTORY,
  decidableState,
  isPending,
  rebuildPendingKeys,
  type HistoryKind,
} from "./history";
import { nextIdx } from "./decision-rows";
import { orm, resultOf, runBatch, type Batched } from "./orm";
import { oneOfValues, toRequestChoice } from "./read-rows";
import { toRequestDecision } from "./read-requests";
import { itemChoices, itemDecisions } from "./schema";
import { choiceRows, oneSelection } from "./selection";
import { currentTurn, itemIdOf } from "./subqueries";
import { bumpVersions } from "./versions";

const qb = new QueryBuilder();

export async function chooseOnScreen(
  db: Db,
  sessionId: string,
  seq: number,
  key: string | null,
  now: string,
): Promise<Result<DecisionRow>> {
  const state = await decidableState(db, "action", sessionId, seq);
  if (!state.ok) {
    return state;
  }
  if (key === null && isPending(state.value)) {
    return invalid("key", "no choice to unset");
  }
  try {
    const [row] = await writeUserRow(
      db,
      sessionId,
      userChoice(db, sessionId, seq, key, now),
    );
    if (row === undefined) {
      return invalid("key", "key is not one of the choices");
    }
    return { ok: true, value: toActionDecision(row) };
  } catch (e) {
    if (isRefused(e, HISTORY.action.decisions)) {
      return { ok: false, error: "already_decided" };
    }
    throw e;
  }
}

async function writeUserRow<Q extends Batched>(
  db: Db,
  sessionId: string,
  insert: Q,
): Promise<Q["_"]["result"]> {
  const results = await runBatch(orm(db), [
    insert,
    ...rebuildPendingKeys(db, sessionId),
    bumpVersions(db, [{ session: sessionId }]),
  ]);
  return resultOf(results, insert);
}

function userChoice(
  db: Db,
  sessionId: string,
  seq: number,
  key: string | null,
  now: string,
) {
  const insert = orm(db).insert(itemDecisions);
  if (key === null) {
    return insert
      .values({
        ...userRow(sessionId, "action", seq, now),
        choice_key: null,
        kind: null,
        reason: null,
      })
      .returning(DECISION_FIELDS);
  }
  return insert
    .select(pressedChoice(sessionId, seq, key, now))
    .returning(DECISION_FIELDS);
}

// kind は、アクションの決着の種類か NULL（CHECK 制約 item_decisions_kind）。
const toActionDecision = (
  r: Omit<DecisionRow, "kind"> & { kind: string | null },
): DecisionRow => ({
  ...r,
  kind: r.kind === null ? null : oneOfValues(r.kind, ACTION_DECISION_KINDS),
});

// 列は item_decisions と同じ順に並べる（INSERT … SELECT は表の列の順に入る）。
function pressedChoice(
  sessionId: string,
  seq: number,
  key: string,
  now: string,
) {
  const ch = itemChoices;
  const row = userRow(sessionId, "action", seq, now);
  return qb
    .select({
      session_id: sql<string>`${row.session_id}`.as("session_id"),
      item_kind: sql<string>`${row.item_kind}`.as("item_kind"),
      item_id: ch.item_id,
      idx: row.idx.as("idx"),
      actor: sql<"user">`${row.actor}`.as("actor"),
      choice_key: ch.key,
      kind: ch.kind,
      reason: ch.reason,
      note: sql<null>`NULL`.as("note"),
      decided_at: sql<string>`${row.decided_at}`.as("decided_at"),
      decided_turn: row.decided_turn.as("decided_turn"),
      read_turn: sql<null>`NULL`.as("read_turn"),
    })
    .from(ch)
    .where(and(eq(ch.item_id, row.item_id), eq(ch.key, key)));
}

// seq の行を replaces_id で指す行があれば、nextIdx が NULL になり、userRow の行は入らない。
const userRow = (
  sessionId: string,
  kind: HistoryKind,
  seq: number,
  now: string,
) => ({
  session_id: sessionId,
  item_kind: kind,
  item_id: itemIdOf(kind, sessionId, seq),
  idx: nextIdx(kind, sessionId, seq, "not_replaced"),
  actor: "user" as const,
  note: null,
  decided_at: now,
  decided_turn: currentTurn(sessionId),
  read_turn: null,
});

const DECISION_FIELDS = {
  idx: itemDecisions.idx,
  actor: itemDecisions.actor,
  choice_key: itemDecisions.choice_key,
  kind: itemDecisions.kind,
  reason: itemDecisions.reason,
  note: itemDecisions.note,
  decided_at: itemDecisions.decided_at,
  decided_turn: itemDecisions.decided_turn,
};

export async function markRequestDone(
  db: Db,
  sessionId: string,
  seq: number,
  done: boolean,
  now: string,
  choiceKey?: string,
): Promise<Result<RequestDecisionRow>> {
  const state = await decidableState(db, "request", sessionId, seq);
  if (!state.ok) {
    return state;
  }
  if (!done && isPending(state.value)) {
    return invalid("done", "the request is not marked as done");
  }
  const pressed = done
    ? await pressedRequestChoice(db, sessionId, seq, choiceKey)
    : NOT_DONE;
  if (!pressed.ok) {
    return pressed;
  }
  try {
    const choice = { choice_key: done ? (choiceKey ?? null) : null };
    const insert = userDone(
      db,
      sessionId,
      seq,
      { ...choice, ...pressed.value },
      now,
    );
    const rows = await writeUserRow(db, sessionId, insert);
    return { ok: true, value: toRequestDecision(firstRow(rows)) };
  } catch (e) {
    if (isRefused(e, HISTORY.request.decisions)) {
      return { ok: false, error: "already_decided" };
    }
    throw e;
  }
}

interface DoneChoice {
  kind: "completed" | "withdrawn" | null;
  reason: Reason | null;
}

const NOT_DONE: { ok: true; value: DoneChoice } = {
  ok: true,
  value: { kind: null, reason: null },
};

async function pressedRequestChoice(
  db: Db,
  sessionId: string,
  seq: number,
  choiceKey: string | undefined,
): Promise<Result<DoneChoice>> {
  const o = orm(db);
  const results = (
    await choiceRows(
      o,
      "request",
      sessionId,
      oneSelection("request", sessionId, seq),
    ).all()
  ).map(toRequestChoice);
  if (results.length === 0 && choiceKey !== undefined) {
    return invalid("choice_key", "the request has no choices");
  }
  if (results.length > 0 && choiceKey === undefined) {
    return invalid(
      "choice_key",
      "choice_key is required for a request with choices",
    );
  }
  const pressed = results.find((r) => r.key === choiceKey);
  if (choiceKey !== undefined && pressed === undefined) {
    return invalid("choice_key", "choice_key is not one of the choices");
  }
  return {
    ok: true,
    value: {
      kind: pressed?.kind ?? "completed",
      reason: pressed?.reason ?? null,
    },
  };
}

function userDone(
  db: Db,
  sessionId: string,
  seq: number,
  { choice_key, kind, reason }: DoneChoice & { choice_key: string | null },
  now: string,
) {
  return orm(db)
    .insert(itemDecisions)
    .values({
      ...userRow(sessionId, "request", seq, now),
      choice_key,
      kind,
      reason,
    })
    .returning(DECISION_FIELDS);
}

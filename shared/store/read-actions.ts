import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  ACTION_DECISION_KINDS,
  type Action,
  type ActionDetail,
  type DecisionRow,
} from "../model/actions";
import { sessionExists, type Db, type Result } from "./db";
import { orm, type Orm } from "./orm";
import {
  groupBy,
  groupComments,
  notNull,
  oneOfValues,
  replacedBySeq,
  toCard,
  toChoice,
} from "./read-rows";
import { itemDecisions, items } from "./schema";
import {
  cardRows,
  choiceRows,
  commentRows,
  oneSelection,
  pendingSelection,
  replacedRows,
  type Selection,
} from "./selection";

const actionRows = (o: Orm, sessionId: string, sel: Selection) => {
  const r = alias(items, "r");
  return o
    .select({
      seq: items.seq,
      title: items.title,
      question: items.question,
      ok_forecast: items.ok_forecast,
      need_forecast: items.need_forecast,
      on_ok: items.on_ok,
      on_ng: items.on_ng,
      // seq の列を 2 つ選ぶと、batch の結果の行のオブジェクトで同じキーの片方が消えるので、名前を変える。
      replaces_seq: sql<number | null>`${r.seq}`.as("replaces_seq"),
      created_at: items.created_at,
      created_turn: items.created_turn,
    })
    .from(items)
    .leftJoin(r, eq(r.id, items.replaces_id))
    .where(
      and(
        eq(items.session_id, sessionId),
        eq(items.item_kind, "action"),
        inArray(items.id, sel),
      ),
    )
    .orderBy(asc(items.seq));
};

// ok_forecast・need_forecast・on_ok・on_ng は、アクションの行では NULL でない。
// CHECK 制約は、shared/store/schema-items.ts の items_action_columns。
type ActionRow = Awaited<ReturnType<typeof actionRows>>[number];
const toAction = (r: ActionRow): Omit<Action, "choices" | "cards"> => ({
  ...r,
  ok_forecast: notNull(r.ok_forecast, "ok_forecast"),
  need_forecast: notNull(r.need_forecast, "need_forecast"),
  on_ok: notNull(r.on_ok, "on_ok"),
  on_ng: notNull(r.on_ng, "on_ng"),
});

const decisionRows = (o: Orm, sessionId: string, sel: Selection) =>
  o
    .select({
      seq: items.seq,
      idx: itemDecisions.idx,
      actor: itemDecisions.actor,
      choice_key: itemDecisions.choice_key,
      kind: itemDecisions.kind,
      reason: itemDecisions.reason,
      note: itemDecisions.note,
      decided_at: itemDecisions.decided_at,
      decided_turn: itemDecisions.decided_turn,
    })
    .from(itemDecisions)
    .innerJoin(items, eq(items.id, itemDecisions.item_id))
    .where(
      and(
        eq(itemDecisions.session_id, sessionId),
        eq(itemDecisions.item_kind, "action"),
        inArray(itemDecisions.item_id, sel),
      ),
    )
    .orderBy(asc(items.seq), asc(itemDecisions.idx));

type ActionDecisionRow = Awaited<ReturnType<typeof decisionRows>>[number];
const toDecision = (r: ActionDecisionRow): DecisionRow & { seq: number } => ({
  ...r,
  kind: r.kind === null ? null : oneOfValues(r.kind, ACTION_DECISION_KINDS),
});

export async function loadActions(
  db: Db,
  sessionId: string,
  sel: Selection,
  withBodies: boolean,
): Promise<Action[]> {
  const o = orm(db);
  const [actions, choices, cards] = await o.batch([
    actionRows(o, sessionId, sel),
    choiceRows(o, "action", sessionId, sel),
    cardRows(o, "action", sessionId, sel),
  ]);
  const choiceMap = groupBy(choices);
  const cardMap = groupBy(cards);
  return actions.map((a) => ({
    ...toAction(a),
    choices: (choiceMap.get(a.seq) ?? []).map(toChoice),
    cards: (cardMap.get(a.seq) ?? []).map((c) => toCard(c, withBodies)),
  }));
}

export type ActionVersion = Omit<ActionDetail, "comments">;

export async function loadActionVersions(
  db: Db,
  sessionId: string,
  sel: Selection,
): Promise<ActionVersion[]> {
  const actions = await loadActions(db, sessionId, sel, true);
  if (actions.length === 0) {
    return [];
  }
  const o = orm(db);
  const [decisions, replaced] = await o.batch([
    decisionRows(o, sessionId, sel),
    replacedRows(o, "action", sessionId, sel),
  ]);
  const decisionMap = groupBy(decisions.map(toDecision));
  const replacedBy = replacedBySeq(replaced);
  return actions.map((a) => ({
    ...a,
    decisions: (decisionMap.get(a.seq) ?? []).map(({ seq: _seq, ...d }) => d),
    replaced_by: replacedBy.get(a.seq) ?? null,
  }));
}

export async function loadActionDetails(
  db: Db,
  sessionId: string,
  sel: Selection,
): Promise<ActionDetail[]> {
  const [versions, comments] = await Promise.all([
    loadActionVersions(db, sessionId, sel),
    commentRows(orm(db), "action", sessionId, sel).all(),
  ]);
  const commentMap = groupComments(comments);
  return versions.map(({ replaced_by, ...a }) => ({
    ...a,
    comments: commentMap.get(a.seq) ?? [],
    replaced_by,
  }));
}

export async function listPending(
  db: Db,
  sessionId: string,
): Promise<Result<Action[]>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  return {
    ok: true,
    value: await loadActions(
      db,
      sessionId,
      pendingSelection("action", sessionId),
      false,
    ),
  };
}

// セッションの有無は確かめない。
export async function loadActionDetail(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<ActionDetail | undefined> {
  const [a] = await loadActionDetails(
    db,
    sessionId,
    oneSelection("action", sessionId, seq),
  );
  return a;
}

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  REQUEST_DECISION_KINDS,
  type RequestDecisionRow,
  type UserRequest,
  type UserRequestDetail,
} from "../model/actions";
import type { Db } from "./db";
import { orm, type Orm } from "./orm";
import {
  groupBy,
  groupComments,
  notNull,
  oneOfValues,
  replacedBySeq,
  toCard,
  toRequestChoice,
} from "./read-rows";
import { currentItemDecisions, itemDecisions, items } from "./schema";
import {
  cardRows,
  choiceRows,
  commentRows,
  oneSelection,
  pendingSelection,
  replacedRows,
  type Selection,
} from "./selection";

// r.kind が REQUEST_DECISION_KINDS のどれかか NULL であることは、CHECK 制約 item_decisions_kind が守る。
export const toRequestDecision = <
  T extends Omit<RequestDecisionRow, "kind"> & { kind: string | null },
>(
  r: T,
): Omit<T, "kind"> & Pick<RequestDecisionRow, "kind"> => ({
  ...r,
  kind: r.kind === null ? null : oneOfValues(r.kind, REQUEST_DECISION_KINDS),
});

export const requestDecisionColumns = (
  t: typeof itemDecisions | typeof currentItemDecisions,
) => ({
  idx: t.idx,
  actor: t.actor,
  choice_key: t.choice_key,
  kind: t.kind,
  reason: t.reason,
  note: t.note,
  decided_at: t.decided_at,
  decided_turn: t.decided_turn,
});

const requestRows = (o: Orm, sessionId: string, sel: Selection) => {
  const r = alias(items, "r");
  return o
    .select({
      seq: items.seq,
      title: items.title,
      type: items.type,
      question: items.question,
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
        eq(items.item_kind, "request"),
        inArray(items.id, sel),
      ),
    )
    .orderBy(asc(items.seq));
};

export async function loadUserRequests(
  db: Db,
  sessionId: string,
  sel: Selection,
  withBodies: boolean,
): Promise<UserRequest[]> {
  const o = orm(db);
  const [requests, choices, cards] = await o.batch([
    requestRows(o, sessionId, sel),
    choiceRows(o, "request", sessionId, sel),
    cardRows(o, "request", sessionId, sel),
  ]);
  const choiceMap = groupBy(choices);
  const cardMap = groupBy(cards);
  // type は、依頼の行では NULL でない（shared/store/schema-items.ts の CHECK 制約 items_request_columns）。
  return requests.map((q) => ({
    ...q,
    type: notNull(q.type, "type"),
    choices: (choiceMap.get(q.seq) ?? []).map(toRequestChoice),
    cards: (cardMap.get(q.seq) ?? []).map((c) => toCard(c, withBodies)),
  }));
}

const decisionRows = (o: Orm, sessionId: string, sel: Selection) =>
  o
    .select({ seq: items.seq, ...requestDecisionColumns(itemDecisions) })
    .from(itemDecisions)
    .innerJoin(items, eq(items.id, itemDecisions.item_id))
    .where(
      and(
        eq(itemDecisions.session_id, sessionId),
        eq(itemDecisions.item_kind, "request"),
        inArray(itemDecisions.item_id, sel),
      ),
    )
    .orderBy(asc(items.seq), asc(itemDecisions.idx));

export async function loadUserRequestVersions(
  db: Db,
  sessionId: string,
  sel: Selection,
): Promise<Omit<UserRequestDetail, "comments">[]> {
  const requests = await loadUserRequests(db, sessionId, sel, true);
  if (requests.length === 0) {
    return [];
  }
  const o = orm(db);
  const [decisions, replaced] = await o.batch([
    decisionRows(o, sessionId, sel),
    replacedRows(o, "request", sessionId, sel),
  ]);
  const decisionMap = groupBy(decisions.map(toRequestDecision));
  const replacedBy = replacedBySeq(replaced);
  return requests.map((q) => ({
    ...q,
    decisions: (decisionMap.get(q.seq) ?? []).map(({ seq: _seq, ...d }) => d),
    replaced_by: replacedBy.get(q.seq) ?? null,
  }));
}

export async function loadUserRequestDetails(
  db: Db,
  sessionId: string,
  sel: Selection,
): Promise<UserRequestDetail[]> {
  const [versions, comments] = await Promise.all([
    loadUserRequestVersions(db, sessionId, sel),
    commentRows(orm(db), "request", sessionId, sel).all(),
  ]);
  const commentMap = groupComments(comments);
  return versions.map(({ replaced_by, ...q }) => ({
    ...q,
    comments: commentMap.get(q.seq) ?? [],
    replaced_by,
  }));
}

// セッションの有無は確かめない。
export async function loadUserRequestDetail(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<UserRequestDetail | undefined> {
  const [q] = await loadUserRequestDetails(
    db,
    sessionId,
    oneSelection("request", sessionId, seq),
  );
  return q;
}

// セッションの有無は確かめないので、listPending の後に呼ぶ。
export function listPendingUserRequests(
  db: Db,
  sessionId: string,
): Promise<UserRequest[]> {
  return loadUserRequests(
    db,
    sessionId,
    pendingSelection("request", sessionId),
    false,
  );
}

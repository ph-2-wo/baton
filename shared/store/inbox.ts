import type { Inbox } from "../model/responses";
import { cardContent, cardLabel } from "../model/card";
import { REQUEST_DECISION_KINDS } from "../model/actions";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "./db";
import { sentBackInARow, type HistoryKind } from "./history";
import { resultOf, type BatchResults, type Orm, type RowOf } from "./orm";
import { oneOfValues } from "./read-rows";
import {
  cards,
  currentItemDecisions,
  itemCards,
  itemChoices,
  itemComments,
  itemDecisions,
  items,
} from "./schema";
import { currentTurn } from "./subqueries";

function inboxDecisions(o: Orm, kind: HistoryKind, sessionId: string) {
  const d = currentItemDecisions;
  const ch = itemChoices;
  return o
    .select({
      seq: items.seq,
      title: items.title,
      choice_key: d.choice_key,
      label: ch.label,
      kind: d.kind,
      reason: d.reason,
      decided_at: d.decided_at,
    })
    .from(d)
    .innerJoin(items, eq(items.id, d.item_id))
    .leftJoin(ch, and(eq(ch.item_id, d.item_id), eq(ch.key, d.choice_key)))
    .where(
      and(
        eq(d.session_id, sessionId),
        eq(d.item_kind, kind),
        eq(d.actor, "user"),
        isNull(d.read_turn),
      ),
    )
    .orderBy(asc(items.seq));
}

function inboxComments(o: Orm, kind: HistoryKind, sessionId: string) {
  const m = itemComments;
  const l = itemCards;
  return o
    .select({
      comment_id: m.comment_id,
      seq: items.seq,
      title: items.title,
      card_key: sql<string | null>`${l.key}`.as("card_key"),
      body: cards.body,
      text: m.text,
      created_at: m.created_at,
      updated_at: m.updated_at,
      deleted_at: m.deleted_at,
    })
    .from(m)
    .innerJoin(items, eq(items.id, m.item_id))
    .leftJoin(l, and(eq(l.item_id, m.item_id), eq(l.card_id, m.card_id)))
    .leftJoin(
      cards,
      and(eq(cards.session_id, m.session_id), eq(cards.card_id, m.card_id)),
    )
    .where(
      and(
        eq(m.session_id, sessionId),
        eq(m.item_kind, kind),
        isNull(m.read_turn),
      ),
    )
    .orderBy(asc(m.comment_id));
}

// startTurn の batch に inboxReads の文をこの順に入れ、結果を同じ順で readInbox に渡す。
export const inboxReads = (o: Orm, sessionId: string) =>
  [
    inboxDecisions(o, "action", sessionId),
    inboxDecisions(o, "request", sessionId),
    inboxComments(o, "action", sessionId),
    inboxComments(o, "request", sessionId),
  ] as const;
type InboxReads = ReturnType<typeof inboxReads>;

// current_item_decisions に無い、actor が user の item_decisions の行の read_turn も、markRead がまとめて埋める。
export const markRead = (o: Orm, sessionId: string) => [
  o
    .update(itemDecisions)
    .set({ read_turn: currentTurn(sessionId) })
    .where(
      and(
        eq(itemDecisions.session_id, sessionId),
        eq(itemDecisions.actor, "user"),
        isNull(itemDecisions.read_turn),
      ),
    ),
  o
    .update(itemComments)
    .set({ read_turn: currentTurn(sessionId) })
    .where(
      and(
        eq(itemComments.session_id, sessionId),
        isNull(itemComments.read_turn),
      ),
    ),
];

type InboxChoiceRow = RowOf<InboxReads[0]>;
type InboxCommentRow = RowOf<InboxReads[2]>;

// user の行の kind は、アクションは approved・withdrawn、依頼は completed・withdrawn だけ。
// CHECK 制約は、item_decisions_kind と item_decisions_action_user。
const USER_ACTION_KINDS = ["approved", "withdrawn"] as const;
const userKind = <const T extends string>(
  kind: string | null,
  values: readonly T[],
): T | null => (kind === null ? null : oneOfValues(kind, values));

const commentState = (r: {
  updated_at: string | null;
  deleted_at: string | null;
}) => {
  if (r.deleted_at !== null) {
    return "deleted";
  }
  return r.updated_at === null ? "new" : "edited";
};

function inboxComment(r: InboxCommentRow): Inbox["comments"][number] {
  const label = r.body === null ? undefined : cardLabel(cardContent(r.body));
  return {
    comment_id: r.comment_id,
    seq: r.seq,
    title: r.title,
    card:
      r.card_key === null
        ? null
        : { key: r.card_key, ...(label === undefined ? {} : { label }) },
    text: r.text,
    state: commentState(r),
    at: r.deleted_at ?? r.updated_at ?? r.created_at,
  };
}

export async function readInbox(
  db: Db,
  sessionId: string,
  reads: InboxReads,
  results: BatchResults,
): Promise<Inbox> {
  const [choices, done, comments, requestComments] = reads;
  return {
    choices: await inboxChoices(db, sessionId, resultOf(results, choices)),
    request_done: await inboxRequestDone(
      db,
      sessionId,
      resultOf(results, done),
    ),
    comments: resultOf(results, comments).map(inboxComment),
    request_comments: resultOf(results, requestComments).map(inboxComment),
  };
}

async function inboxChoices(
  db: Db,
  sessionId: string,
  rows: InboxChoiceRow[],
): Promise<Inbox["choices"]> {
  const choices: Inbox["choices"] = [];
  for (const r of rows) {
    const item: Inbox["choices"][number] = {
      seq: r.seq,
      title: r.title,
      choice_key: r.choice_key,
      label: r.label,
      kind: userKind(r.kind, USER_ACTION_KINDS),
      reason: r.reason,
      decided_at: r.decided_at,
    };
    if (r.reason === "sent_back") {
      item.sent_back_in_a_row = await sentBackInARow(db, sessionId, r.seq);
    }
    choices.push(item);
  }
  return choices;
}

async function inboxRequestDone(
  db: Db,
  sessionId: string,
  rows: InboxChoiceRow[],
): Promise<Inbox["request_done"]> {
  const requestDone: Inbox["request_done"] = [];
  for (const r of rows) {
    const item: Inbox["request_done"][number] = {
      seq: r.seq,
      title: r.title,
      done: r.kind === "completed",
      choice_key: r.choice_key,
      label: r.label,
      kind: userKind(r.kind, REQUEST_DECISION_KINDS),
      reason: r.reason,
      decided_at: r.decided_at,
    };
    if (r.reason === "sent_back") {
      item.sent_back_in_a_row = await sentBackInARow(
        db,
        sessionId,
        r.seq,
        "request",
      );
    }
    requestDone.push(item);
  }
  return requestDone;
}

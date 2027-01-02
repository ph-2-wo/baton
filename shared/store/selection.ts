import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import {
  type AnySQLiteColumn,
  QueryBuilder,
  alias,
} from "drizzle-orm/sqlite-core";
import type { ScreenScope } from "../model/responses";
import type { Statement } from "./db";
import type { HistoryKind } from "./history";
import { statementOf, type Orm } from "./orm";
import {
  cards,
  itemCards,
  itemChoices,
  itemComments,
  items,
  pendingItems,
} from "./schema";

const qb = new QueryBuilder();

type Item = Record<
  "id" | "session_id" | "item_kind" | "replaces_id",
  AnySQLiteColumn
>;
type ItemChild = Record<
  "session_id" | "item_kind" | "item_id",
  AnySQLiteColumn
>;

// shared/store/chains.ts の生の SQL に埋めるときは、selectionSql で sql と params に直す。
export type Selection =
  | ReturnType<typeof pendingSelection>
  | ReturnType<typeof sessionSelection>
  | ReturnType<typeof oneSelection>
  | ReturnType<typeof earlierSelection>
  | ReturnType<typeof screenSelection>;

export const pendingSelection = (kind: HistoryKind, sessionId: string) =>
  qb
    .select({ id: pendingItems.id })
    .from(pendingItems)
    .where(
      and(
        eq(pendingItems.session_id, sessionId),
        eq(pendingItems.item_kind, kind),
      ),
    );

export const sessionSelection = (kind: HistoryKind, sessionId: string) =>
  qb
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.session_id, sessionId), eq(items.item_kind, kind)));

export const oneSelection = (
  kind: HistoryKind,
  sessionId: string,
  seq: number,
) =>
  qb
    .select({ id: items.id })
    .from(items)
    .where(
      and(
        eq(items.session_id, sessionId),
        eq(items.item_kind, kind),
        eq(items.seq, seq),
      ),
    );

// 再帰の WITH はクエリビルダーで書けないので、sql テンプレートで書く。
export const earlierSelection = (
  kind: HistoryKind,
  sessionId: string,
  seq: number,
) =>
  qb
    .select({ id: items.id })
    .from(items)
    .where(
      inArray(
        items.id,
        sql`(WITH RECURSIVE earlier(id) AS (
          SELECT ${items.replaces_id} FROM ${items}
          WHERE ${and(
            eq(items.session_id, sessionId),
            eq(items.item_kind, kind),
            eq(items.seq, seq),
          )}
          UNION ALL
          SELECT ${items.replaces_id} FROM ${items} JOIN earlier ON ${items.id} = earlier.id
        ) SELECT id FROM earlier WHERE id IS NOT NULL)`,
      ),
    );

export const screenSelection = (
  kind: HistoryKind,
  sessionId: string,
  scope: ScreenScope,
) => {
  const i = alias(items, "i");
  return qb
    .select({ id: i.id })
    .from(i)
    .where(
      and(
        eq(i.session_id, sessionId),
        eq(i.item_kind, kind),
        notReplaced(i),
        scope === "open" ? isPending(i) : undefined,
      ),
    );
};

function notReplaced(i: Item) {
  const r = alias(items, "r");
  return notExists(
    qb
      .select({ x: sql`1` })
      .from(r)
      .where(eq(r.replaces_id, i.id)),
  );
}

const isPending = (i: Item) =>
  inArray(
    i.id,
    qb
      .select({ id: pendingItems.id })
      .from(pendingItems)
      .where(
        and(
          eq(pendingItems.session_id, i.session_id),
          eq(pendingItems.item_kind, i.item_kind),
        ),
      ),
  );

// 返す Statement の sql は括弧の無い SELECT で、params は sql の ? に順に入れる値。
export const selectionSql = (sel: Selection): Statement => statementOf(sel);

// session_id と item_kind は、セッションから始まる index を使うために付ける。
const ofSelected = (
  t: ItemChild,
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
) =>
  and(
    eq(t.session_id, sessionId),
    eq(t.item_kind, kind),
    inArray(t.item_id, sel),
  );

export const choiceRows = (
  db: Orm,
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
) =>
  db
    .select({
      seq: items.seq,
      key: itemChoices.key,
      label: itemChoices.label,
      kind: itemChoices.kind,
      reason: itemChoices.reason,
      recommended: itemChoices.recommended,
    })
    .from(itemChoices)
    .innerJoin(items, eq(items.id, itemChoices.item_id))
    .where(ofSelected(itemChoices, kind, sessionId, sel))
    .orderBy(asc(items.seq), asc(itemChoices.idx));

// seq は、sel が選んだ items の行でなく、それを replaces_id で指す items の行の seq。
export const replacedRows = (
  db: Orm,
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
) => {
  const r = alias(items, "r");
  return db
    .select({
      // 同じ名前の列（seq）を 2 つ選ぶと、batch の結果の行で片方が消えるので、名前を変える。
      replaces_seq: sql<number>`${r.seq}`.as("replaces_seq"),
      seq: items.seq,
    })
    .from(items)
    .innerJoin(r, eq(r.id, items.replaces_id))
    .where(
      and(
        eq(items.session_id, sessionId),
        eq(items.item_kind, kind),
        inArray(items.replaces_id, sel),
      ),
    );
};

export function cardRows(
  db: Orm,
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
) {
  const l = alias(itemCards, "l");
  const i = alias(items, "i");
  const c = alias(cards, "c");
  return db
    .select({
      seq: i.seq,
      key: l.key,
      card_id: l.card_id,
      body: c.body,
      changed:
        sql<number>`CASE WHEN ${notExists(inPrevious(l, i))} THEN 1 ELSE 0 END`.as(
          "changed",
        ),
    })
    .from(l)
    .innerJoin(i, eq(i.id, l.item_id))
    .innerJoin(c, and(eq(c.session_id, l.session_id), eq(c.card_id, l.card_id)))
    .where(ofSelected(l, kind, sessionId, sel))
    .orderBy(asc(i.seq), asc(l.idx));
}

function inPrevious(l: { card_id: AnySQLiteColumn }, i: Item) {
  const x = alias(itemCards, "x");
  return qb
    .select({ x: sql`1` })
    .from(x)
    .where(and(eq(x.item_id, i.replaces_id), eq(x.card_id, l.card_id)));
}

// seq は、for_seq の items の行でなく、item_comments を書いた items の行の seq。
export function commentRows(
  db: Orm,
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
) {
  const i = alias(items, "i");
  const m = alias(itemComments, "m");
  const w = alias(items, "w");
  return db
    .select({
      // seq の列を 2 つ選ぶと、batch の結果の行のオブジェクトで同じキーの片方が消えるので、名前を変える。
      for_seq: sql<number>`${i.seq}`.as("for_seq"),
      comment_id: m.comment_id,
      seq: w.seq,
      card_id: m.card_id,
      text: m.text,
      created_at: m.created_at,
      updated_at: m.updated_at,
    })
    .from(i)
    .innerJoin(
      m,
      and(eq(m.session_id, i.session_id), eq(m.item_kind, i.item_kind)),
    )
    .innerJoin(w, eq(w.id, m.item_id))
    .where(
      and(
        eq(i.session_id, sessionId),
        eq(i.item_kind, kind),
        inArray(i.id, sel),
        isNull(m.deleted_at),
        or(eq(m.item_id, i.id), onCardOf(i, m)),
      ),
    )
    .orderBy(asc(i.seq), asc(m.comment_id));
}

function onCardOf(i: Item, m: { card_id: AnySQLiteColumn }) {
  const x = alias(itemCards, "x");
  return exists(
    qb
      .select({ x: sql`1` })
      .from(x)
      .where(and(eq(x.item_id, i.id), eq(x.card_id, m.card_id))),
  );
}

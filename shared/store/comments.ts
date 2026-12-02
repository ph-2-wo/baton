import type { Comment } from "../model/actions";
import type { CommentRequest } from "../model/requests";
import {
  firstRow,
  invalid,
  isPkConflict,
  rowsOf,
  sessionExists,
  type Db,
  type Result,
} from "./db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { HISTORY, itemExists, type HistoryKind } from "./history";
import { orm, resultOf, runBatch, statementOf, type RowOf } from "./orm";
import { notNull } from "./read-rows";
import { itemCards, itemComments } from "./schema";
import { itemIdOf, nextCommentId } from "./subqueries";
import { bumpVersions } from "./versions";

export type CommentTarget = "action" | "request";

// comment_id は、アクションへのコメントと依頼へのコメントを通した、セッションの最大 + 1。
export async function addComment(
  db: Db,
  sessionId: string,
  target: CommentTarget,
  seq: number,
  req: CommentRequest,
  now: string,
): Promise<Result<Comment>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  if (!(await itemExists(db, target, sessionId, seq))) {
    return { ok: false, error: HISTORY[target].notFound };
  }
  if (
    req.card_id !== undefined &&
    !(await isCardOf(db, target, sessionId, seq, req.card_id))
  ) {
    return invalid("card_id", `card_id is not a card of this ${target}`);
  }
  return insertComment(db, sessionId, target, seq, req, now);
}

const commentInsert = (
  db: Db,
  sessionId: string,
  target: CommentTarget,
  seq: number,
  req: CommentRequest,
  now: string,
) =>
  orm(db)
    .insert(itemComments)
    .values({
      session_id: sessionId,
      comment_id: nextCommentId(sessionId),
      item_kind: target,
      item_id: itemIdOf(target, sessionId, seq),
      card_id: req.card_id ?? null,
      text: req.text,
      created_at: now,
    })
    .returning({
      comment_id: itemComments.comment_id,
      card_id: itemComments.card_id,
      text: itemComments.text,
      created_at: itemComments.created_at,
      updated_at: itemComments.updated_at,
    });

// 返す Comment の seq は、入れた item_comments の行の item_id が指す items の行の seq。
async function insertComment(
  db: Db,
  sessionId: string,
  target: CommentTarget,
  seq: number,
  req: CommentRequest,
  now: string,
): Promise<Result<Comment>> {
  const query = commentInsert(db, sessionId, target, seq, req, now);
  // Db に直に渡すのは、失敗を drizzle-orm の DrizzleQueryError に包ませず、isPkConflict に届けるため。
  const statements = [
    statementOf(query),
    statementOf(bumpVersions(db, [{ session: sessionId }])),
  ];
  for (let attempt = 0; ; attempt++) {
    try {
      const [inserted] = await db.transaction(statements);
      const { comment_id, ...rest } = firstRow(
        rowsOf<RowOf<typeof query>>(inserted),
      );
      return { ok: true, value: { comment_id, seq, ...rest } };
    } catch (e) {
      if (attempt === 0 && isPkConflict(e, "item_comments")) {
        continue;
      }
      throw e;
    }
  }
}

async function isCardOf(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
  cardId: number,
): Promise<boolean> {
  const l = itemCards;
  const row = await orm(db)
    .select({ x: sql`1` })
    .from(l)
    .where(
      and(eq(l.item_id, itemIdOf(kind, sessionId, seq)), eq(l.card_id, cardId)),
    )
    .get();
  return row !== undefined;
}

// updateComment が read_turn を NULL に戻すのは、inbox.ts の inboxReads に、書き換えた行をもう一度読ませるため。
async function updateComment(
  db: Db,
  sessionId: string,
  commentId: number,
  set: { text?: string; updated_at?: string; deleted_at?: string },
) {
  const o = orm(db);
  const update = o
    .update(itemComments)
    .set({ ...set, read_turn: null })
    .where(
      and(
        eq(itemComments.session_id, sessionId),
        eq(itemComments.comment_id, commentId),
        isNull(itemComments.deleted_at),
      ),
    )
    .returning({
      updated_at: itemComments.updated_at,
      deleted_at: itemComments.deleted_at,
    });
  const results = await runBatch(o, [
    update,
    bumpVersions(db, [{ session: sessionId }]),
  ]);
  const [row] = resultOf(results, update);
  return row;
}

export async function editComment(
  db: Db,
  sessionId: string,
  commentId: number,
  text: string,
  now: string,
): Promise<Result<{ updated_at: string }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const row = await updateComment(db, sessionId, commentId, {
    text,
    updated_at: now,
  });
  return row
    ? { ok: true, value: { updated_at: notNull(row.updated_at, "updated_at") } }
    : { ok: false, error: "comment_not_found" };
}

export async function deleteComment(
  db: Db,
  sessionId: string,
  commentId: number,
  now: string,
): Promise<Result<{ deleted_at: string }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const row = await updateComment(db, sessionId, commentId, {
    deleted_at: now,
  });
  return row
    ? { ok: true, value: { deleted_at: notNull(row.deleted_at, "deleted_at") } }
    : { ok: false, error: "comment_not_found" };
}

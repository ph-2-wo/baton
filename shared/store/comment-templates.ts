import { COMMENT_TEMPLATE_MAX_COUNT } from "../model/limits";
import type { CommentTemplateRequest } from "../model/requests";
import type { CommentTemplate } from "../model/responses";
import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import { rowsOf, sessionExists, type Db, type Result } from "./db";
import { orm, resultOf, runBatch, statementOf } from "./orm";
import { notNull } from "./read-rows";
import { commentTemplates } from "./schema";
import { bumpVersions } from "./versions";

const t = commentTemplates;

export async function addCommentTemplate(
  db: Db,
  sessionId: string,
  req: CommentTemplateRequest,
  now: string,
): Promise<Result<CommentTemplate>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  // 個数の確かめと INSERT を 1 文で行うのは、同時に作っても上限を超えないようにするため。
  // drizzle-orm の insert().select() は表の列を全部、定義の順に選ぶことを求めるので、列を並べた sql テンプレートで書く。
  const qb = new QueryBuilder();
  const live = qb.select({ n: count() }).from(t).where(isNull(t.deleted_at));
  const column = (c: { name: string }) => sql.identifier(c.name);
  const statement = statementOf(
    sql`INSERT INTO ${t} (${column(t.body)}, ${column(t.created_at)}, ${column(t.updated_at)})
       SELECT ${req.body}, ${now}, ${now}
       WHERE ${live} < ${COMMENT_TEMPLATE_MAX_COUNT}
       RETURNING ${column(t.id)}, ${column(t.body)}`,
  );
  const [inserted] = await db.transaction([
    statement,
    statementOf(bumpVersions(db, ["comment_templates"])),
  ]);
  const [row] = rowsOf<CommentTemplate>(inserted);
  return row
    ? { ok: true, value: row }
    : { ok: false, error: "too_many_comment_templates" };
}

async function updateTemplate(
  db: Db,
  id: number,
  set: { body?: string; updated_at?: string; deleted_at?: string },
) {
  const o = orm(db);
  const update = o
    .update(t)
    .set(set)
    .where(and(eq(t.id, id), isNull(t.deleted_at)))
    .returning({ updated_at: t.updated_at, deleted_at: t.deleted_at });
  const results = await runBatch(o, [
    update,
    bumpVersions(db, ["comment_templates"]),
  ]);
  const [row] = resultOf(results, update);
  return row;
}

export async function editCommentTemplate(
  db: Db,
  sessionId: string,
  id: number,
  req: CommentTemplateRequest,
  now: string,
): Promise<Result<{ updated_at: string }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const row = await updateTemplate(db, id, { body: req.body, updated_at: now });
  return row
    ? { ok: true, value: { updated_at: row.updated_at } }
    : { ok: false, error: "comment_template_not_found" };
}

export async function deleteCommentTemplate(
  db: Db,
  sessionId: string,
  id: number,
  now: string,
): Promise<Result<{ deleted_at: string }>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const row = await updateTemplate(db, id, { deleted_at: now });
  return row
    ? { ok: true, value: { deleted_at: notNull(row.deleted_at, "deleted_at") } }
    : { ok: false, error: "comment_template_not_found" };
}

export async function listCommentTemplates(db: Db): Promise<CommentTemplate[]> {
  return orm(db)
    .select({ id: t.id, body: t.body })
    .from(t)
    .where(isNull(t.deleted_at))
    .orderBy(asc(t.id));
}

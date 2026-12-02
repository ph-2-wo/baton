import type {
  ScreenTerm,
  Term,
  TermBodyDeleted,
  TermBodyInput,
  TermBodyRestored,
  TermBodySaved,
  TermInput,
  TermSaved,
  UserDeletedNotice,
  UserDeletedTerm,
} from "../model/requests";
import {
  type SQL,
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
} from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { firstRow, sessionExists, type Db, type Result } from "./db";
import { orm, resultOf, runBatch, type Batched, type Orm } from "./orm";
import { notNull } from "./read-rows";
import { sessions, terms } from "./schema";
import { bumpVersions, type DataResource } from "./versions";

const termInsert = (o: Orm, sessionId: string, t: TermInput, now: string) =>
  o
    .insert(terms)
    .values({
      term: t.term,
      body: t.body,
      session_id: sessionId,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: terms.id });

export function insertTerms(
  db: Db,
  sessionId: string,
  input: readonly TermInput[] | undefined,
  now: string,
): Batched[] {
  const o = orm(db);
  return (input ?? []).map((t) => termInsert(o, sessionId, t, now));
}

// insertTerms を足した batch の bumpVersions に渡す。
export const registeredResources = (
  sessionId: string,
  input: readonly TermInput[] | undefined,
): [DataResource, ...DataResource[]] =>
  input?.length ? [{ session: sessionId }, "terms"] : [{ session: sessionId }];

// userDeletedNotices は、登録の batch より前に呼ぶ。
// insertTerms が足す terms の行は deleted_by が NULL で結果に入らないので、batch の外で先に読んでも結果は変わらない。
export async function userDeletedNotices(
  db: Db,
  input: readonly TermInput[] | undefined,
): Promise<UserDeletedNotice[]> {
  const words = [...new Set((input ?? []).map((t) => t.term))];
  if (words.length === 0) {
    return [];
  }
  const rows = await orm(db)
    .select({ id: terms.id, term: terms.term, deleted_at: terms.deleted_at })
    .from(terms)
    .where(and(eq(terms.deleted_by, "user"), inArray(terms.term, words)))
    .orderBy(asc(terms.term), asc(terms.id));
  return rows.map((r) => ({
    ...r,
    deleted_at: notNull(r.deleted_at, "deleted_at"),
  }));
}

export const withNotices = (notices: UserDeletedNotice[]) =>
  notices.length > 0 ? { user_deleted: notices } : {};

export async function saveTerm(
  db: Db,
  sessionId: string,
  input: TermInput,
  now: string,
): Promise<Result<TermSaved>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const notices = await userDeletedNotices(db, [input]);
  const o = orm(db);
  const insert = termInsert(o, sessionId, input, now);
  const results = await runBatch(o, [insert, bumpVersions(db, ["terms"])]);
  const { id } = firstRow(resultOf(results, insert));
  return {
    ok: true,
    value: { id, term: input.term, updated_at: now, ...withNotices(notices) },
  };
}

async function updateTerm(
  db: Db,
  id: number,
  set: Partial<typeof terms.$inferInsert>,
  where: SQL | undefined,
): Promise<Result<{ term: string }>> {
  const o = orm(db);
  const update = o
    .update(terms)
    .set(set)
    .where(and(eq(terms.id, id), where))
    .returning({ term: terms.term });
  const results = await runBatch(o, [update, bumpVersions(db, ["terms"])]);
  const [row] = resultOf(results, update);
  return row === undefined
    ? { ok: false, error: "term_not_found" }
    : { ok: true, value: row };
}

export async function editTermBody(
  db: Db,
  sessionId: string,
  id: number,
  input: TermBodyInput,
  now: string,
): Promise<Result<TermBodySaved>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const r = await updateTerm(
    db,
    id,
    { body: input.body, updated_at: now },
    isNull(terms.deleted_at),
  );
  return r.ok
    ? { ok: true, value: { id, term: r.value.term, updated_at: now } }
    : r;
}

export async function deleteTermBody(
  db: Db,
  sessionId: string,
  id: number,
  by: "user" | "agent",
  now: string,
): Promise<Result<TermBodyDeleted>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const r = await updateTerm(
    db,
    id,
    {
      deleted_at: now,
      deleted_by: by,
      deleted_session_id: by === "user" ? sessionId : null,
    },
    isNull(terms.deleted_at),
  );
  return r.ok
    ? { ok: true, value: { id, term: r.value.term, deleted_at: now } }
    : r;
}

const RESTORED = {
  deleted_at: null,
  deleted_by: null,
  deleted_session_id: null,
};

export async function restoreTermBody(
  db: Db,
  sessionId: string,
  id: number,
): Promise<Result<TermBodyRestored>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const r = await updateTerm(db, id, RESTORED, isNotNull(terms.deleted_at));
  return r.ok ? { ok: true, value: { id, term: r.value.term } } : r;
}

export async function restoreTermBodyDeletedFromScreen(
  db: Db,
  sessionId: string,
  id: number,
): Promise<Result<TermBodyRestored>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  const r = await updateTerm(
    db,
    id,
    RESTORED,
    and(
      isNotNull(terms.deleted_at),
      eq(terms.deleted_by, "user"),
      eq(terms.deleted_session_id, sessionId),
    ),
  );
  return r.ok ? { ok: true, value: { id, term: r.value.term } } : r;
}

const termRows = <F extends Record<string, SQLiteColumn>>(
  db: Db,
  extra: F,
  where: SQL,
) =>
  orm(db)
    .select({
      id: terms.id,
      term: terms.term,
      body: terms.body,
      workspace: sessions.workspace,
      ...extra,
    })
    .from(terms)
    .innerJoin(sessions, eq(sessions.id, terms.session_id))
    .where(where)
    .orderBy(asc(terms.term), asc(terms.id));

export async function listTerms(db: Db): Promise<Term[]> {
  return termRows(db, {}, isNull(terms.deleted_at));
}

export async function listScreenTerms(db: Db): Promise<ScreenTerm[]> {
  return termRows(
    db,
    { session_id: terms.session_id },
    isNull(terms.deleted_at),
  );
}

export async function listUserDeletedTerms(db: Db): Promise<UserDeletedTerm[]> {
  const rows = await termRows(
    db,
    { deleted_at: terms.deleted_at },
    eq(terms.deleted_by, "user"),
  );
  return rows.map((r) => ({
    ...r,
    deleted_at: notNull(r.deleted_at, "deleted_at"),
  }));
}

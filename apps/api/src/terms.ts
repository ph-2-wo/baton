import type { TermBodyInput, TermInput } from "../../../shared/model/requests";
import { failure } from "../../../shared/http";
import { sessionExists, type Db } from "../../../shared/store/db";
import {
  deleteTermBody,
  editTermBody,
  listTerms,
  listUserDeletedTerms,
  restoreTermBody,
  saveTerm,
} from "../../../shared/store/terms";

export async function readTerms(db: Db, sessionId: string) {
  if (!(await sessionExists(db, sessionId))) {
    throw failure({ ok: false, error: "session_not_found" });
  }
  return {
    terms: await listTerms(db),
    deleted_by_user: await listUserDeletedTerms(db),
  };
}

export async function addTerm(
  db: Db,
  sessionId: string,
  req: TermInput,
  now: string,
) {
  const r = await saveTerm(db, sessionId, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function editTerm(
  db: Db,
  sessionId: string,
  id: number,
  req: TermBodyInput,
  now: string,
) {
  const r = await editTermBody(db, sessionId, id, req, now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function removeTerm(
  db: Db,
  sessionId: string,
  id: number,
  now: string,
) {
  const r = await deleteTermBody(db, sessionId, id, "agent", now);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function restoreTerm(db: Db, sessionId: string, id: number) {
  const r = await restoreTermBody(db, sessionId, id);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

import type { EarlierVersionsResponse } from "../model/responses";
import { sessionExists, type Db, type Result } from "./db";
import { HISTORY, itemExists, type HistoryKind } from "./history";
import { loadActionVersions } from "./read-actions";
import { loadUserRequestVersions } from "./read-requests";
import { earlierSelection } from "./selection";

export async function loadEarlierVersions(
  db: Db,
  sessionId: string,
  kind: HistoryKind,
  seq: number,
): Promise<Result<EarlierVersionsResponse>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  if (!(await itemExists(db, kind, sessionId, seq))) {
    return { ok: false, error: HISTORY[kind].notFound };
  }
  const sel = earlierSelection(kind, sessionId, seq);
  const versions: EarlierVersionsResponse["versions"] =
    kind === "action"
      ? (await loadActionVersions(db, sessionId, sel)).map((a) => ({
          item_kind: "action" as const,
          ...a,
        }))
      : (await loadUserRequestVersions(db, sessionId, sel)).map((q) => ({
          item_kind: "request" as const,
          ...q,
        }));
  return { ok: true, value: { versions } };
}

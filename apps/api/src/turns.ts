import type { PendingResponse } from "../../../shared/model/responses";
import type { Db } from "../../../shared/store/db";
import { failure } from "../../../shared/http";
import { listPendingDeferrals } from "../../../shared/store/deferrals";
import { listPending } from "../../../shared/store/read-actions";
import { listPendingUserRequests } from "../../../shared/store/read-requests";

// 画面のパスの形（/sessions/{session_id}）は apps/ui/src/page.ts と揃える。
function pageUrl(
  uiUrl: string | undefined,
  sessionId: string,
): string | undefined {
  const raw = uiUrl?.trim();
  if (!raw) {
    return undefined;
  }
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" || u.href !== `${u.origin}/`) {
    return undefined;
  }
  return `${u.origin}/sessions/${encodeURIComponent(sessionId)}`;
}

export async function readPending(
  db: Db,
  sessionId: string,
  withBodies: boolean,
  uiUrl: string | undefined,
): Promise<PendingResponse> {
  const r = await listPending(db, sessionId, withBodies);
  if (!r.ok) {
    throw failure(r);
  }
  const requests = await listPendingUserRequests(db, sessionId, withBodies);
  const deferrals = await listPendingDeferrals(db, sessionId);
  const sessionPageUrl = pageUrl(uiUrl, sessionId);
  return {
    actions: r.value,
    requests,
    deferrals,
    ...(sessionPageUrl === undefined ? {} : { page_url: sessionPageUrl }),
  };
}

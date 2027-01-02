import type { UserRequest } from "../model/actions";
import type {
  ScreenAction,
  ScreenData,
  ScreenHistory,
  ScreenRequest,
  ScreenScope,
} from "../model/responses";
import { and, eq, inArray } from "drizzle-orm";
import { rowsOf, type Db, type Result } from "./db";
import { versionHistory, type ChainVersion } from "../version-history";
import {
  chainCommentRows,
  chainRows,
  groupChains,
  groupSeen,
  seenRows,
  type ChainRow,
  type Seen,
  type SeenRow,
} from "./chains";
import { loadActionVersions, type ActionVersion } from "./read-actions";
import {
  loadUserRequests,
  requestDecisionColumns,
  toRequestDecision,
} from "./read-requests";
import { groupComments, type CommentRow } from "./read-rows";
import { orm, type Orm } from "./orm";
import { currentItemDecisions, items, sessions } from "./schema";
import { screenSelection, type Selection } from "./selection";

export async function loadScreenData(
  db: Db,
  sessionId: string,
  scope: ScreenScope,
): Promise<Result<ScreenData>> {
  const actionSel = screenSelection("action", sessionId, scope);
  const sel = screenSelection("request", sessionId, scope);
  const [session, details, requests, extra] = await Promise.all([
    orm(db)
      .select({
        turn: sessions.turn,
        workspace: sessions.workspace,
        agent: sessions.agent,
        place: sessions.place,
      })
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .get(),
    loadActionVersions(db, sessionId, actionSel),
    loadUserRequests(db, sessionId, sel, true),
    screenExtras(db, sessionId, actionSel, sel),
  ]);
  if (session === undefined) {
    return { ok: false, error: "session_not_found" };
  }
  return {
    ok: true,
    value: {
      turn: session.turn,
      workspace: session.workspace,
      agent: session.agent,
      place: session.place,
      actions: screenActions(details, extra),
      requests: screenRequests(requests, extra),
    },
  };
}

type ScreenExtras = Awaited<ReturnType<typeof screenExtras>>;

const requestCurrentRows = (o: Orm, sessionId: string, sel: Selection) =>
  o
    .select({
      seq: items.seq,
      ...requestDecisionColumns(currentItemDecisions),
    })
    .from(currentItemDecisions)
    .innerJoin(items, eq(items.id, currentItemDecisions.item_id))
    .where(
      and(
        eq(currentItemDecisions.session_id, sessionId),
        eq(currentItemDecisions.item_kind, "request"),
        inArray(currentItemDecisions.item_id, sel),
      ),
    );

// chainRows・seenRows・chainCommentRows は再帰の WITH を使い、drizzle-orm のクエリビルダーでは書けない。
// なので、shared/store/chains.ts の生の SQL を transaction で読む。
async function screenExtras(
  db: Db,
  sessionId: string,
  actionSel: Selection,
  sel: Selection,
) {
  const o = orm(db);
  const [
    decisions,
    [
      actionChains,
      requestChains,
      actionSeen,
      requestSeen,
      actionComments,
      requestComments,
    ],
  ] = await Promise.all([
    requestCurrentRows(o, sessionId, sel).all(),
    db.transaction([
      chainRows("action", sessionId, actionSel),
      chainRows("request", sessionId, sel),
      seenRows("action", sessionId, actionSel),
      seenRows("request", sessionId, sel),
      chainCommentRows("action", sessionId, actionSel),
      chainCommentRows("request", sessionId, sel),
    ]),
  ]);
  return {
    actionHistory: groupChains(rowsOf<ChainRow>(actionChains)),
    requestHistory: groupChains(rowsOf<ChainRow>(requestChains)),
    actionSeen: groupSeen(rowsOf<SeenRow>(actionSeen)),
    requestSeen: groupSeen(rowsOf<SeenRow>(requestSeen)),
    requestCurrent: new Map(
      decisions.map(toRequestDecision).map(({ seq, ...d }) => [seq, d]),
    ),
    actionComments: groupComments(rowsOf<CommentRow>(actionComments)),
    requestComments: groupComments(rowsOf<CommentRow>(requestComments)),
  };
}

const screenHistory = (
  versions: ChainVersion[],
  seen: Seen | undefined,
): ScreenHistory => ({
  chain: versions.map((v) => v.seq),
  seen_through: seen?.through ?? null,
  ...versionHistory(versions, seen?.compared ?? null),
});

const screenActions = (
  details: ActionVersion[],
  extra: ScreenExtras,
): ScreenAction[] =>
  details.map((a) => ({
    ...a,
    ...screenHistory(
      extra.actionHistory.get(a.seq) ?? [],
      extra.actionSeen.get(a.seq),
    ),
    current: a.decisions.at(-1) ?? null,
    editable: a.replaced_by === null,
    chain_comments: extra.actionComments.get(a.seq) ?? [],
  }));

const screenRequests = (
  requests: UserRequest[],
  extra: ScreenExtras,
): ScreenRequest[] =>
  requests.map((q) => ({
    ...q,
    ...screenHistory(
      extra.requestHistory.get(q.seq) ?? [],
      extra.requestSeen.get(q.seq),
    ),
    current: extra.requestCurrent.get(q.seq) ?? null,
    editable: true,
    chain_comments: extra.requestComments.get(q.seq) ?? [],
  }));

import { and, eq } from "drizzle-orm";
import type { Choice, RequestChoice } from "../model/actions";
import type { RegisterRequest, UserDeletedNotice } from "../model/requests";
import type { RegisterResponse } from "../model/responses";
import {
  firstRow,
  invalid,
  isPkConflict,
  isRefused,
  isReplacedConflict,
  isSeqConflict,
  type Db,
  type Failure,
  type Result,
} from "./db";
import {
  HISTORY,
  currentState,
  isPending,
  sentBackInARow,
  type HistoryKind,
} from "./history";
import { insertAgentDecision, type AgentDecisionInsert } from "./decision-rows";
import {
  planCards,
  plannedSummary,
  type PlannedCard,
  type PrevCard,
} from "./card-plan";
import { nextCardId, prevCardRows } from "./card-rows";
import { orm, type Batched } from "./orm";
import { itemChoices, items } from "./schema";
import { choiceRows, oneSelection } from "./selection";
import { lastItemId } from "./subqueries";
import { withNotices } from "./terms";

type Replaces = NonNullable<RegisterRequest["replaces"]>;
export type Warning = NonNullable<RegisterResponse["warning"]>;

// withdraw が true なら、replaces の行に withdrawalOf で actor が agent の取り下げの item_decisions の行を入れる。
export interface Previous<C> {
  withdraw: boolean;
  cards: PrevCard[];
  question: string | null;
  choices: C[];
}

export const NOTHING_REPLACED: { ok: true; value: Previous<never> } = {
  ok: true,
  value: { withdraw: false, cards: [], question: null, choices: [] },
};

// question・choices は、req に無ければ Previous の question・choices。
export interface Registration<R, C> {
  sessionId: string;
  req: R;
  now: string;
  withdraw: boolean;
  question: string | null;
  choices: readonly C[];
  userDeleted: UserDeletedNotice[];
}

export async function replacementOf(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
): Promise<Result<{ withdraw: boolean }>> {
  const state = await currentState(db, kind, sessionId, seq);
  if (state === "missing" || state.replaced) {
    return { ok: false, error: "replaces_not_pending" };
  }
  if (isPending(state.current)) {
    return { ok: true, value: { withdraw: true } };
  }
  if (state.current?.actor === "user" && state.current.kind === "withdrawn") {
    return { ok: true, value: { withdraw: false } };
  }
  return { ok: false, error: "replaces_not_pending" };
}

export async function previousRows(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
) {
  const o = orm(db);
  const [cards, item, choices] = await o.batch([
    prevCardRows(o, kind, sessionId, seq),
    o
      .select({ question: items.question, type: items.type })
      .from(items)
      .where(
        and(
          eq(items.session_id, sessionId),
          eq(items.item_kind, kind),
          eq(items.seq, seq),
        ),
      ),
    choiceRows(o, kind, sessionId, oneSelection(kind, sessionId, seq)),
  ]);
  return { cards, item: firstRow(item), choices };
}

export const withdrawalOf = (
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  replaces: Replaces,
  now: string,
): AgentDecisionInsert =>
  insertAgentDecision(
    db,
    kind,
    sessionId,
    replaces.seq,
    "withdrawn",
    replaces.reason,
    replaces.note ?? null,
    now,
    "pending",
  );

export function insertChoiceRows(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  choices: readonly (Choice | RequestChoice)[],
): Batched[] {
  const o = orm(db);
  return choices.map((c, idx) =>
    o.insert(itemChoices).values({
      session_id: sessionId,
      item_kind: kind,
      item_id: lastItemId(kind, sessionId),
      key: c.key,
      idx,
      label: c.label,
      kind: c.kind,
      reason: c.reason,
      recommended: c.recommended ? 1 : 0,
    }),
  );
}

// replacementOf の後に、次のどちらかの行が入ると当たる。
// - req.replaces の items の行を指す、kind が NULL でない item_decisions の行
// - req.replaces の items の行を replaces_id で指す items の行
export const isReplacementRace = (e: unknown, kind: HistoryKind) =>
  isRefused(e, HISTORY[kind].decisions) || isReplacedConflict(e);

export async function writeRegistration(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  req: Pick<RegisterRequest, "cards" | "order" | "replaces">,
  prevCards: PrevCard[],
  write: (plan: PlannedCard[]) => Promise<RegisterResponse>,
  refused: (e: unknown) => Failure | undefined,
): Promise<Result<RegisterResponse>> {
  for (let attempt = 0; ; attempt++) {
    const plan = planCards(
      prevCards,
      req.cards,
      req.order,
      await nextCardId(db, sessionId),
      req.replaces !== undefined,
      kind,
    );
    if (!plan.ok) {
      return invalid(plan.field ?? "cards", plan.message);
    }
    try {
      return { ok: true, value: await write(plan.value) };
    } catch (e) {
      const failure = refused(e);
      if (failure !== undefined) {
        return failure;
      }
      if (attempt === 0 && (isSeqConflict(e) || isPkConflict(e, "cards"))) {
        continue;
      }
      throw e;
    }
  }
}

export async function registered(
  db: Db,
  kind: HistoryKind,
  r: Registration<Pick<RegisterRequest, "replaces">, unknown>,
  seq: number,
  plan: PlannedCard[],
  warning: Warning,
): Promise<RegisterResponse> {
  const streak = r.req.replaces
    ? await sentBackInARow(db, r.sessionId, r.req.replaces.seq, kind)
    : 0;
  return {
    seq,
    cards: plannedSummary(plan),
    ...(Object.keys(warning).length > 0 ? { warning } : {}),
    ...(streak > 0 ? { sent_back_in_a_row: streak } : {}),
    ...withNotices(r.userDeleted),
  };
}

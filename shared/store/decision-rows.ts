import { and, eq, isNotNull, notExists, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/sqlite-core";
import type { Reason } from "../model/limits";
import type { Db } from "./db";
import type { HistoryKind } from "./history";
import { orm } from "./orm";
import { currentItemDecisions, itemDecisions, items } from "./schema";
import { currentTurn, itemIdOf } from "./subqueries";

const qb = new QueryBuilder();

// nextIdx は、when の条件を満たさなければ idx を NULL にし、item_decisions の NOT NULL 制約で Statement を失敗させる。
// 呼ぶ側が batch の前に確かめた後に条件が変わっても、INSERT の中で nextIdx がもう一度確かめるので、batch ごと取り消される。
export function nextIdx(
  kind: HistoryKind,
  sessionId: string,
  seq: number,
  when: "not_replaced" | "pending",
) {
  const next = qb
    .select({ idx: sql<number>`COALESCE(MAX(${itemDecisions.idx}), -1) + 1` })
    .from(itemDecisions)
    .where(eq(itemDecisions.item_id, itemIdOf(kind, sessionId, seq)));
  const guard = guardOf(kind, sessionId, seq, when);
  return sql<number>`(SELECT CASE WHEN ${guard} THEN (${next}) ELSE NULL END)`;
}

function guardOf(
  kind: HistoryKind,
  sessionId: string,
  seq: number,
  when: "not_replaced" | "pending",
) {
  if (when === "pending") {
    const c = currentItemDecisions;
    return notExists(
      qb
        .select({ x: sql`1` })
        .from(c)
        .where(
          and(eq(c.item_id, itemIdOf(kind, sessionId, seq)), isNotNull(c.kind)),
        ),
    );
  }
  return notExists(
    qb
      .select({ x: sql`1` })
      .from(items)
      .where(eq(items.replaces_id, itemIdOf(kind, sessionId, seq))),
  );
}

type AgentOutcome =
  "approved" | "partially_approved" | "withdrawn" | "deferred" | "completed";

// item_decisions の read_turn は、エージェントがその item_decisions の行を知ったターン。
// エージェントは自分が書いた行を書いたときに知っている。
export function insertAgentDecision(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
  outcome: AgentOutcome,
  reason: Reason | null,
  note: string | null,
  now: string,
  when: "not_replaced" | "pending",
) {
  return orm(db)
    .insert(itemDecisions)
    .values({
      session_id: sessionId,
      item_kind: kind,
      item_id: itemIdOf(kind, sessionId, seq),
      idx: nextIdx(kind, sessionId, seq, when),
      actor: "agent",
      choice_key: null,
      kind: outcome,
      reason,
      note,
      decided_at: now,
      decided_turn: currentTurn(sessionId),
      read_turn: currentTurn(sessionId),
    })
    .returning({ decided_turn: itemDecisions.decided_turn });
}

export type AgentDecisionInsert = ReturnType<typeof insertAgentDecision>;

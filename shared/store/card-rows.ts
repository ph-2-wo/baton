import { and, asc, eq, sql } from "drizzle-orm";
import type { PlannedCard } from "./card-plan";
import type { Db } from "./db";
import type { HistoryKind } from "./history";
import { orm, type Batched, type Orm } from "./orm";
import { cards, itemCards } from "./schema";
import { itemIdOf, lastItemId } from "./subqueries";

export function prevCardRows(
  o: Orm,
  kind: HistoryKind,
  sessionId: string,
  seq: number,
) {
  return o
    .select({
      key: itemCards.key,
      card_id: itemCards.card_id,
      body: cards.body,
    })
    .from(itemCards)
    .innerJoin(
      cards,
      and(
        eq(cards.session_id, itemCards.session_id),
        eq(cards.card_id, itemCards.card_id),
      ),
    )
    .where(eq(itemCards.item_id, itemIdOf(kind, sessionId, seq)))
    .orderBy(asc(itemCards.idx));
}

export async function nextCardId(db: Db, sessionId: string): Promise<number> {
  const row = await orm(db)
    .select({ n: sql<number>`COALESCE(MAX(${cards.card_id}), 0)` })
    .from(cards)
    .where(eq(cards.session_id, sessionId))
    .get();
  return (row?.n ?? 0) + 1;
}

export function insertPlannedCards(
  db: Db,
  kind: HistoryKind,
  sessionId: string,
  plan: PlannedCard[],
): Batched[] {
  const o = orm(db);
  const inserts = plan.flatMap((p) =>
    p.insert
      ? [
          o.insert(cards).values({
            session_id: sessionId,
            card_id: p.card_id,
            body: p.insert.body,
          }),
        ]
      : [],
  );
  const links = plan.map((p, idx) =>
    o.insert(itemCards).values({
      session_id: sessionId,
      item_kind: kind,
      item_id: lastItemId(kind, sessionId),
      idx,
      key: p.key,
      card_id: p.card_id,
    }),
  );
  return [...inserts, ...links];
}

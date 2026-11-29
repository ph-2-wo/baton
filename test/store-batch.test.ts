import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { orm, resultOf, runBatch } from "../shared/store/orm";
import { cards, sessions } from "../shared/store/schema";
import { NOW } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

function seeded() {
  const o = orm(sqliteDb(migratedDatabase()));
  const session = o
    .insert(sessions)
    .values({ id: "s1", workspace: "r", created_at: NOW });
  const card = (cardId: number) =>
    o
      .insert(cards)
      .values({ session_id: "s1", card_id: cardId, body: `{"n":${cardId}}` })
      .returning({ card_id: cards.card_id, body: cards.body });
  const countCards = o
    .select({ n: count() })
    .from(cards)
    .where(eq(cards.session_id, "s1"));
  return { o, session, card, countCards };
}

describe("write batches through runBatch", () => {
  it("reads each statement's result by that statement, whatever comes before it", async () => {
    const { o, session, card, countCards } = seeded();
    const extra = [1, 2, 3].map(card);
    const last = card(4);
    const results = await runBatch(o, [session, ...extra, last, countCards]);
    expect(resultOf(results, last)).toEqual([{ card_id: 4, body: '{"n":4}' }]);
    expect(resultOf(results, countCards)).toEqual([{ n: 4 }]);
  });

  it("runs nothing and returns no results for an empty batch", async () => {
    const { o, countCards } = seeded();
    const results = await runBatch(o, []);
    expect(results.results).toEqual([]);
    expect(() => resultOf(results, countCards)).toThrow(
      "expected the statement in the batch",
    );
  });

  it("rolls back every statement of the batch when one of them fails", async () => {
    const { o, session, card, countCards } = seeded();
    await runBatch(o, [session]);
    await expect(runBatch(o, [card(1), card(2), card(1)])).rejects.toThrow();
    const after = await runBatch(o, [countCards]);
    expect(resultOf(after, countCards)).toEqual([{ n: 0 }]);
  });
});

import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  DbError,
  isDeferralRefused,
  isPkConflict,
  isRefused,
  isSeqConflict,
} from "../shared/store/db";
import { orm } from "../shared/store/orm";
import { cards, sessions } from "../shared/store/schema";
import { NOW } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("did not throw");
};

function seeded() {
  const o = orm(sqliteDb(migratedDatabase()));
  const card = { session_id: "s1", card_id: 1, body: "{}" };
  return {
    o,
    card,
    insertSession: () =>
      o
        .insert(sessions)
        .values({ id: "s1", workspace: "r", created_at: NOW })
        .run(),
  };
}

describe("constraint errors through drizzle-orm", () => {
  it("recognizes a primary key conflict of a single statement, wrapped in DrizzleQueryError", async () => {
    const { o, card, insertSession } = seeded();
    await insertSession();
    await o.insert(cards).values(card).run();
    const e = await failure(o.insert(cards).values(card).run());
    expect(e).toBeInstanceOf(DrizzleQueryError);
    expect([isPkConflict(e, "cards"), isSeqConflict(e)]).toEqual([true, false]);
  });

  it("recognizes a primary key conflict in a batch, which drizzle-orm does not wrap", async () => {
    const { o, card, insertSession } = seeded();
    await insertSession();
    const e = await failure(
      o.batch([o.insert(cards).values(card), o.insert(cards).values(card)]),
    );
    expect(e).not.toBeInstanceOf(DrizzleQueryError);
    expect(isPkConflict(e, "cards")).toBe(true);
  });

  it("takes the kind from the DbError in the cause, not from bound values that look like a constraint error", () => {
    const e = new DrizzleQueryError(
      "insert into item_decisions values (?)",
      [
        "UNIQUE constraint failed: cards.session_id, cards.card_id",
        "NOT NULL constraint failed: deferrals.seq",
      ],
      new DbError(
        { kind: "not_null", table: "item_decisions", column: "idx" },
        new Error("NOT NULL constraint failed: item_decisions.idx"),
      ),
    );
    expect([
      isRefused(e, "item_decisions"),
      isPkConflict(e, "cards"),
      isDeferralRefused(e),
    ]).toEqual([true, false, false]);
  });
});

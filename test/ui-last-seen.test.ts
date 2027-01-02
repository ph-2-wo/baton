import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { S, setup, text } from "./helpers";
import { data } from "./ui-fixtures";

describe("last seen version", () => {
  const replace = (
    t: ReturnType<typeof setup>,
    seq: number,
    extra: Record<string, unknown>,
  ) =>
    t.register("差分を見る", {
      replaces: { seq, reason: "sent_back" },
      ...extra,
    });
  const comment = (
    t: ReturnType<typeof setup>,
    path: string,
    extra: Record<string, unknown> = {},
  ) =>
    t.ui("POST", `/sessions/${S}/${path}/comments`, {
      text: "読んだ",
      ...extra,
    });
  const choices = [
    { key: "go", label: "進める", kind: "approved" },
    { key: "back", label: "直す", kind: "withdrawn", reason: "sent_back" },
  ];
  const cardId = (
    a: { cards: { key: string; card_id: number }[] },
    key: string,
  ) => a.cards.find((c) => c.key === key)?.card_id;
  const four = () => [
    text("a", "a1"),
    text("b", "b1"),
    text("c", "c1"),
    text("d", "d1"),
  ];

  async function started() {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", { cards: four(), choices });
    return t;
  }

  it("shows no mark and no seen version when nothing was put on the first version before it was issued again", async () => {
    const t = await started();
    await replace(t, 1, { cards: [text("b", "b2")] });
    expect((await t.detail(1)).decisions).toMatchObject([
      { actor: "agent", kind: "withdrawn" },
    ]);
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen, a.older_cards]).toEqual([
      null,
      [],
      [],
    ]);
  });

  it("marks the card changed in the second version when the first has a comment", async () => {
    const t = await started();
    await comment(t, "actions/1");
    await replace(t, 1, { cards: [text("b", "b2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen, a.older_cards]).toEqual([
      1,
      [cardId(a, "b")],
      [],
    ]);
  });

  it("marks the cards changed in the versions after the last seen one when the middle version was not seen", async () => {
    const t = await started();
    await comment(t, "actions/1");
    await replace(t, 1, { cards: [text("b", "b2")] });
    await replace(t, 2, { cards: [text("d", "d2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.chain).toEqual([1, 2, 3]);
    expect([a.seen_through, a.changed_since_seen, a.older_cards]).toEqual([
      1,
      [cardId(a, "b"), cardId(a, "d")],
      [],
    ]);
  });

  it("does not change the marks when the newest version itself gets a comment, and then says the newest version is seen", async () => {
    const t = await started();
    await comment(t, "actions/1");
    await replace(t, 1, { cards: [text("b", "b2")] });
    await replace(t, 2, { cards: [text("d", "d2")] });
    await comment(t, "actions/3");
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen]).toEqual([
      3,
      [cardId(a, "b"), cardId(a, "d")],
    ]);
  });

  it("compares with the newest seen version before the newest one, and marks the cards changed before it as older", async () => {
    const t = await started();
    await replace(t, 1, { cards: [text("b", "b2")] });
    await comment(t, "actions/2");
    await replace(t, 2, { cards: [text("c", "c2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen, a.older_cards]).toEqual([
      2,
      [cardId(a, "c")],
      [cardId(a, "b")],
    ]);
  });

  it("compares with the last seen version of a chain of four, and treats the earlier versions as seen though nothing was put on them", async () => {
    const t = await started();
    await replace(t, 1, { cards: [text("b", "b2")] });
    await replace(t, 2, { cards: [text("c", "c2")] });
    await comment(t, "actions/3");
    await replace(t, 3, { cards: [text("d", "d2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.chain).toEqual([1, 2, 3, 4]);
    expect([
      a.seen_through,
      a.compared_with,
      a.changed_since_seen,
      a.older_cards,
    ]).toEqual([3, 3, [cardId(a, "d")], [cardId(a, "b"), cardId(a, "c")]]);
  });

  it("says which version it compares with, and does not move it when the newest version itself gets a comment", async () => {
    const t = await started();
    expect(itemAt((await data(t)).actions, 0).compared_with).toBeNull();
    await comment(t, "actions/1");
    await replace(t, 1, { cards: [text("b", "b2")] });
    await replace(t, 2, { cards: [text("d", "d2")] });
    expect(itemAt((await data(t)).actions, 0).compared_with).toBe(1);
    await comment(t, "actions/3");
    const a = itemAt((await data(t)).actions, 0);
    expect([
      a.chain,
      a.seen_through,
      a.compared_with,
      a.changed_since_seen,
    ]).toEqual([[1, 2, 3], 3, 1, [cardId(a, "b"), cardId(a, "d")]]);
  });

  it("has no compared version when only the newest version itself has a comment", async () => {
    const t = await started();
    await replace(t, 1, { cards: [text("b", "b2")] });
    await comment(t, "actions/2");
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.compared_with, a.changed_since_seen]).toEqual([
      2,
      null,
      [],
    ]);
  });

  it("counts a decision that was pressed and then released as seen", async () => {
    const t = await started();
    await t.choose(1, "go");
    await t.choose(1, null);
    await replace(t, 1, { cards: [text("b", "b2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen]).toEqual([
      1,
      [cardId(a, "b")],
    ]);
  });

  it("counts the user's own decision that the next version replaces", async () => {
    const t = await started();
    await t.choose(1, "back");
    await replace(t, 1, { cards: [text("b", "b2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect((await t.detail(1)).decisions).toMatchObject([
      { actor: "user", kind: "withdrawn" },
    ]);
    expect([a.seen_through, a.changed_since_seen]).toEqual([
      1,
      [cardId(a, "b")],
    ]);
  });

  it("counts a comment that was deleted as seen", async () => {
    const t = await started();
    await comment(t, "actions/1");
    await t.ui("DELETE", `/sessions/${S}/comments/1`);
    await replace(t, 1, { cards: [text("b", "b2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect([a.seen_through, a.changed_since_seen]).toEqual([
      1,
      [cardId(a, "b")],
    ]);
  });

  it("counts a carried over card comment only for the version it was written on", async () => {
    const t = await started();
    await comment(t, "actions/1", { card_id: 1 });
    await replace(t, 1, { cards: [text("b", "b2")] });
    await replace(t, 2, { cards: [text("d", "d2")] });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.chain_comments).toHaveLength(1);
    expect([a.seen_through, a.changed_since_seen]).toEqual([
      1,
      [cardId(a, "b"), cardId(a, "d")],
    ]);
  });

  it("says the same for a request, counting its done mark and comment, and not the agent's withdrawal", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("設定値 を取る", {
      cards: [text("how", "一", "手順"), text("note", "メモ", "メモ")],
    });
    await t.ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true });
    await t.ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: false });
    await t.registerRequest("設定値 を取る", {
      cards: [text("how", "二", "手順")],
      replaces: { seq: 1, reason: "sent_back" },
    });
    await t.registerRequest("設定値 を取る", {
      cards: [text("note", "メモ2", "メモ")],
      replaces: { seq: 2, reason: "sent_back" },
    });
    const q = itemAt((await data(t)).requests, 0);
    const id = (key: string) =>
      (q.cards as { key: string; card_id: number }[]).find((c) => c.key === key)
        ?.card_id;
    expect([q.chain, q.seen_through, q.changed_since_seen]).toEqual([
      [1, 2, 3],
      1,
      [id("how"), id("note")],
    ]);
  });
});

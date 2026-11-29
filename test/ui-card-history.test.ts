import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { S, setup, text } from "./helpers";
import { data } from "./ui-fixtures";

describe("card history", () => {
  const replace = (
    t: ReturnType<typeof setup>,
    seq: number,
    extra: Record<string, unknown>,
  ) =>
    t.register("差分を見る", {
      replaces: { seq, reason: "sent_back" },
      ...extra,
    });

  const history = (t: ReturnType<typeof setup>, path: string) =>
    t.ui("GET", `/sessions/${S}/${path}/card-history`);

  interface History {
    seqs: number[];
    cards: { key: string; card_ids: (number | null)[] }[];
    contents: {
      card_id: number;
      label?: string;
      content: {
        title?: string;
        parts: { part: string; body?: string; diff?: string }[];
      };
    }[];
  }
  const historyOf = async (t: ReturnType<typeof setup>, path: string) => {
    const r = await history(t, path);
    expect(r.status).toBe(200);
    return r.body as unknown as History;
  };
  const shownAt = (h: History, key: string) =>
    (h.cards.find((c) => c.key === key)?.card_ids ?? []).map((id) => {
      if (id === null) {
        return null;
      }
      const p = h.contents.find((x) => x.card_id === id)?.content.parts[0];
      return p?.body ?? p?.diff ?? null;
    });

  const flow = {
    key: "flow",
    part: "mermaid",
    title: "流れ",
    body: "flowchart LR\n A --> B",
  };
  const code = (diff: string) => ({
    key: "code",
    part: "diff",
    file: "a.ts",
    diff,
  });

  async function threeVersions() {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [
        text("intro", "一", "はじめに"),
        text("note", "外すカード1", "メモ"),
        flow,
        text("risk", "懸念1", "懸念"),
        code("+a"),
        text("extra", "外すカード2", "補足"),
      ],
    });
    await replace(t, 1, {
      cards: [text("intro", "二", "はじめに"), text("risk", "懸念2", "懸念")],
      order: ["intro", "flow", "risk", "code", "extra"],
    });
    await replace(t, 2, {
      cards: [
        text("intro", "三", "はじめに"),
        text("added", "足した", "足した"),
        code("+b"),
      ],
      order: ["intro", "added", "flow", "risk", "code"],
    });
    return t;
  }

  it("says in the screen data the chain of versions, the cards that changed before and the removed cards, without the earlier contents", async () => {
    const t = await threeVersions();
    await t.ui("POST", `/sessions/${S}/actions/2/comments`, { text: "読んだ" });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.seq).toBe(3);
    expect(a.chain).toEqual([1, 2, 3]);
    expect(a.cards.map((c) => [c.key, c.changed])).toEqual([
      ["intro", true],
      ["added", true],
      ["flow", false],
      ["risk", false],
      ["code", true],
    ]);
    const idOf = (key: string) => a.cards.find((c) => c.key === key)?.card_id;
    expect(a.seen_through).toBe(2);
    expect(a.changed_since_seen).toEqual([
      idOf("intro"),
      idOf("added"),
      idOf("code"),
    ]);
    expect(a.older_cards).toEqual([
      a.cards.find((c) => c.key === "risk")?.card_id,
    ]);
    expect(a.removed_cards).toEqual([
      { key: "extra", label: "補足", removed_in: 3, after: "code" },
      { key: "note", label: "メモ", removed_in: 2, after: "intro" },
    ]);
    expect(JSON.stringify(a.removed_cards)).not.toContain("外すカード");
    // 画面は chain の位置で版の番号を決め、card-history の seqs の位置で版ごとの card_id を引くので、2 つは同じ並びでなければならない。
    expect((await historyOf(t, "actions/3")).seqs).toEqual(a.chain);
  });

  it("says a card added in an earlier version and not changed since as changed before", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", { cards: [text("a", "a")] });
    await replace(t, 1, { cards: [text("b", "b")], order: ["a", "b"] });
    await replace(t, 2, { cards: [] });
    await t.ui("POST", `/sessions/${S}/actions/2/comments`, { text: "読んだ" });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.cards.map((c) => [c.key, c.changed])).toEqual([
      ["a", false],
      ["b", false],
    ]);
    expect(a.changed_since_seen).toEqual([]);
    expect(a.older_cards).toEqual([
      a.cards.find((c) => c.key === "b")?.card_id,
    ]);
  });

  it("says a chain of one version, nothing changed before and nothing removed for a new action", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", { cards: [text("a", "a"), text("b", "b")] });
    const a = itemAt((await data(t)).actions, 0);
    expect([
      a.chain,
      a.seen_through,
      a.changed_since_seen,
      a.older_cards,
      a.removed_cards,
    ]).toEqual([[1], null, [], [], []]);
  });

  it("places a removed card after the nearest earlier card still in the version, or at the top when there is none", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [text("x", "x"), text("a", "a"), text("y", "y"), text("z", "z")],
    });
    await replace(t, 1, { cards: [], order: ["a"] });
    expect(
      itemAt((await data(t)).actions, 0).removed_cards.map((r) => [
        r.key,
        r.after,
      ]),
    ).toEqual([
      ["x", null],
      ["y", "a"],
      ["z", "a"],
    ]);
  });

  it("places a card removed in an older version by that version's order, keeping two removed cards in a row in their order", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [
        text("x", "x"),
        text("a", "a"),
        text("y", "y"),
        text("z", "z"),
        text("b", "b"),
      ],
    });
    await replace(t, 1, { cards: [], order: ["b", "a"] });
    await replace(t, 2, { cards: [text("a", "a2")] });
    expect(
      itemAt((await data(t)).actions, 0).removed_cards.map((r) => [
        r.key,
        r.after,
        r.removed_in,
      ]),
    ).toEqual([
      ["x", null, 2],
      ["y", "a", 2],
      ["z", "a", 2],
    ]);
  });

  it("puts removed cards that share an after in the order of the version each was last in, newest first", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [text("a", "a"), text("x", "x"), text("y", "y"), text("b", "b")],
    });
    await replace(t, 1, { cards: [], order: ["a", "y", "b"] });
    await replace(t, 2, { cards: [], order: ["a", "b"] });
    expect(
      itemAt((await data(t)).actions, 0).removed_cards.map((r) => [
        r.key,
        r.after,
        r.removed_in,
      ]),
    ).toEqual([
      ["y", "a", 3],
      ["x", "a", 2],
    ]);
  });

  it("follows a card removed, added again and removed again by the last version it was in", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [text("a", "a"), text("x", "一回目", "メモ")],
    });
    await replace(t, 1, { cards: [], order: ["a"] });
    await replace(t, 2, {
      cards: [text("x", "二回目", "やり直したメモ")],
      order: ["x", "a"],
    });
    await replace(t, 3, { cards: [], order: ["a"] });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.removed_cards).toEqual([
      { key: "x", label: "やり直したメモ", removed_in: 4, after: null },
    ]);
    const h = await historyOf(t, "actions/4");
    expect(h.seqs).toEqual(a.chain);
    expect(shownAt(h, "x")).toEqual(["一回目", null, "二回目", null]);
  });

  it("names a removed card without a title by the head of its body, whitespace folded, and a titled one by its title", async () => {
    const t = setup();
    await t.turn();
    const body =
      "最初の行です。\n\n  二行目はここから   続きます。それからさらに長い文が続いて三十文字を超えます";
    await t.register("差分を見る", {
      cards: [text("a", "a"), text("x", body), text("y", "本文", "題")],
    });
    await replace(t, 1, { cards: [], order: ["a"] });
    const a = itemAt((await data(t)).actions, 0);
    expect(a.removed_cards.map((r) => [r.key, r.label])).toEqual([
      ["x", Array.from(body.replaceAll(/\s+/gu, " ")).slice(0, 30).join("")],
      ["y", "題"],
    ]);
  });

  it("names a removed card by the title of the last version it was in, not an earlier one", async () => {
    const t = setup();
    await t.turn();
    await t.register("差分を見る", {
      cards: [text("a", "a"), text("x", "一", "旧題")],
    });
    await replace(t, 1, { cards: [text("x", "二", "新題")] });
    await replace(t, 2, { cards: [], order: ["a"] });
    expect(
      itemAt((await data(t)).actions, 0).removed_cards.map((r) => r.label),
    ).toEqual(["新題"]);
  });

  it("says a request's cards that changed before like an action's", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("設定値 を取る", {
      cards: [text("how", "一", "手順"), text("note", "メモ", "メモ")],
    });
    await t.registerRequest("設定値 を取る", {
      cards: [text("how", "二", "手順")],
      replaces: { seq: 1, reason: "sent_back" },
    });
    await t.registerRequest("設定値 を取る", {
      cards: [],
      replaces: { seq: 2, reason: "sent_back" },
    });
    await t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
      text: "読んだ",
    });
    const q = itemAt((await data(t)).requests, 0);
    expect(q.chain).toEqual([1, 2, 3]);
    expect(q.older_cards).toEqual([
      (q.cards as { key: string; card_id: number }[]).find(
        (c) => c.key === "how",
      )?.card_id,
    ]);
  });

  it("returns every version of each card key by version, with each content once", async () => {
    const t = await threeVersions();
    const h = await historyOf(t, "actions/3");
    expect(h.seqs).toEqual([1, 2, 3]);
    expect(h.cards.map((c) => c.key)).toEqual([
      "intro",
      "added",
      "flow",
      "risk",
      "code",
      "extra",
      "note",
    ]);
    expect(shownAt(h, "intro")).toEqual(["一", "二", "三"]);
    expect(shownAt(h, "added")).toEqual([null, null, "足した"]);
    expect(shownAt(h, "risk")).toEqual(["懸念1", "懸念2", "懸念2"]);
    expect(shownAt(h, "code")).toEqual(["+a", "+a", "+b"]);
    expect(shownAt(h, "extra")).toEqual(["外すカード2", "外すカード2", null]);
    expect(shownAt(h, "note")).toEqual(["外すカード1", null, null]);
    const cardIds = (key: string) =>
      h.cards.find((c) => c.key === key)?.card_ids ?? [];
    expect(new Set(cardIds("flow")).size).toBe(1);
    expect(cardIds("risk")[1]).toBe(cardIds("risk")[2]);
    expect(cardIds("risk")[0]).not.toBe(cardIds("risk")[1]);
    const used = [
      ...new Set(
        h.cards.flatMap((c) => c.card_ids).filter((id) => id !== null),
      ),
    ].toSorted((a, b) => a - b);
    expect(h.contents.map((c) => c.card_id).toSorted((a, b) => a - b)).toEqual(
      used,
    );
    expect(
      h.contents.find((c) => c.card_id === cardIds("code")[2]),
    ).toMatchObject({
      label: "a.ts",
      content: { parts: [{ part: "diff", diff: "+b" }] },
    });
  });

  it("returns the versions up to that action when asked for a middle version, and the one version of a new action", async () => {
    const t = await threeVersions();
    expect((await historyOf(t, "actions/2")).seqs).toEqual([1, 2]);
    const first = await historyOf(t, "actions/1");
    expect(first.seqs).toEqual([1]);
    expect(first.cards.map((c) => [c.key, c.card_ids.length])).toEqual(
      ["intro", "note", "flow", "risk", "code", "extra"].map((k) => [k, 1]),
    );
  });

  it("returns the versions of a replaced request, including a version without cards, and says it in the screen data", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("設定値 を取る");
    await t.registerRequest("設定値 を取る", {
      cards: [
        text("how", "一", "手順"),
        text("back", "設定値", "返してほしいもの"),
      ],
      order: ["how", "back"],
      replaces: { seq: 1, reason: "sent_back" },
    });
    await t.registerRequest("設定値 を取る", {
      cards: [text("how", "二", "手順")],
      order: ["how"],
      replaces: { seq: 2, reason: "sent_back" },
    });
    expect(
      (await data(t)).requests.map((q) => [q.seq, q.chain, q.removed_cards]),
    ).toEqual([
      [
        3,
        [1, 2, 3],
        [
          {
            key: "back",
            label: "返してほしいもの",
            removed_in: 3,
            after: "how",
          },
        ],
      ],
    ]);
    const h = await historyOf(t, "user-requests/3");
    expect(h.seqs).toEqual([1, 2, 3]);
    expect(h.seqs).toEqual(itemAt((await data(t)).requests, 0).chain);
    expect(shownAt(h, "how")).toEqual([null, "一", "二"]);
    expect(shownAt(h, "back")).toEqual([null, "設定値", null]);
  });

  it("refuses an unknown session, action or request, a wrong seq and a method other than GET", async () => {
    const t = await threeVersions();
    expect(
      await t.ui("GET", `/sessions/none/actions/1/card-history`),
    ).toMatchObject({ status: 404, body: { error: "session_not_found" } });
    expect(await history(t, "actions/9")).toMatchObject({
      status: 404,
      body: { error: "action_not_found" },
    });
    expect(await history(t, "user-requests/1")).toMatchObject({
      status: 404,
      body: { error: "user_request_not_found" },
    });
    expect(await history(t, "actions/0")).toMatchObject({
      status: 400,
      body: { field: "seq" },
    });
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/card-history`, {}),
    ).toMatchObject({ status: 405, body: { error: "method_not_allowed" } });
  });
});

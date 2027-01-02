import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { S, action, setup, text } from "./helpers";
import { data } from "./ui-fixtures";

describe("version history", () => {
  const replace = (
    t: ReturnType<typeof setup>,
    seq: number,
    extra: Record<string, unknown>,
  ) =>
    t.register("差分を見る", {
      replaces: { seq, reason: "sent_back" },
      ...extra,
    });

  const earlier = (t: ReturnType<typeof setup>, path: string) =>
    t.ui("GET", `/sessions/${S}/${path}/earlier-versions`);

  interface Version {
    item_kind: string;
    seq: number;
    question: string | null;
    title: string;
    choices: { label: string }[];
    decisions: { actor: string; kind: string | null }[];
    cards: {
      key: string;
      content: { parts: { body?: string; diff?: string }[] };
    }[];
  }
  const earlierOf = async (t: ReturnType<typeof setup>, path: string) => {
    const r = await earlier(t, path);
    expect(r.status).toBe(200);
    return (r.body as unknown as { versions: Version[] }).versions;
  };
  const shownAt = (versions: Version[], key: string) =>
    versions.map((v) => {
      const p = v.cards.find((c) => c.key === key)?.content.parts[0];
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
    expect(shownAt(await earlierOf(t, "actions/4"), "x")).toEqual([
      "一回目",
      null,
      "二回目",
    ]);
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

  it("returns the versions before that action, oldest first, each with the cards it had", async () => {
    const t = await threeVersions();
    const versions = await earlierOf(t, "actions/3");
    expect(versions.map((v) => [v.item_kind, v.seq])).toEqual([
      ["action", 1],
      ["action", 2],
    ]);
    expect(versions.map((v) => v.cards.map((c) => c.key))).toEqual([
      ["intro", "note", "flow", "risk", "code", "extra"],
      ["intro", "flow", "risk", "code", "extra"],
    ]);
    expect(shownAt(versions, "intro")).toEqual(["一", "二"]);
    expect(shownAt(versions, "risk")).toEqual(["懸念1", "懸念2"]);
    expect(shownAt(versions, "code")).toEqual(["+a", "+a"]);
    expect(shownAt(versions, "note")).toEqual(["外すカード1", null]);
  });

  it("returns only the versions before a middle one, and none for the first", async () => {
    const t = await threeVersions();
    expect((await earlierOf(t, "actions/2")).map((v) => v.seq)).toEqual([1]);
    expect(await earlierOf(t, "actions/1")).toEqual([]);
  });

  it("returns the question, the title, the choices and the decisions an earlier version had, and leaves its comments to the screen data", async () => {
    const t = setup();
    await t.turn();
    await t.register("前の題", {
      question: "前の問い？",
      choices: [
        { key: "go", label: "進める", kind: "approved" },
        { key: "back", label: "戻す", kind: "withdrawn", reason: "sent_back" },
      ],
    });
    await t.ui("PUT", `/sessions/${S}/actions/1/choice`, { key: "back" });
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, { text: "前へ" });
    await replace(t, 1, {});
    const [before] = await earlierOf(t, "actions/2");
    expect(before).toMatchObject({
      question: "前の問い？",
      title: "前の題",
      choices: [{ label: "進める" }, { label: "戻す" }],
    });
    expect(before?.decisions[0]).toMatchObject({
      actor: "user",
      kind: "withdrawn",
    });
    expect(before).not.toHaveProperty("comments");
  });

  it("gives an action the comments written on every version of it, but not the deleted ones", async () => {
    const t = await threeVersions();
    const write = (seq: number, body: string) =>
      t.ui("POST", `/sessions/${S}/actions/${seq}/comments`, { text: body });
    await write(3, "今へ");
    await write(1, "初めへ");
    await write(2, "消す");
    await t.ui("DELETE", `/sessions/${S}/comments/3`);
    expect(
      itemAt((await data(t)).actions, 0).chain_comments.map((c) => [
        c.seq,
        c.text,
      ]),
    ).toEqual([
      [3, "今へ"],
      [1, "初めへ"],
    ]);
  });

  it("returns the earlier versions of a replaced request, including a version without cards, and says the chain in the screen data", async () => {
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
    const versions = await earlierOf(t, "user-requests/3");
    expect(versions.map((v) => [v.item_kind, v.seq])).toEqual([
      ["request", 1],
      ["request", 2],
    ]);
    expect(shownAt(versions, "how")).toEqual([null, "一"]);
    expect(shownAt(versions, "back")).toEqual([null, "設定値"]);
  });

  it("returns the versions of the session in the path when another session has the same numbers", async () => {
    const t = setup();
    const other = "other";
    const sessions = [S, other];
    for (const session of sessions) {
      await t.agent.turn({ workspace: "o/r" }, session);
      await t.agent.register(
        action("一", { cards: [text("a", `${session} の一`)] }),
        session,
      );
      await t.agent.register(
        action("二", {
          cards: [text("a", `${session} の二`)],
          replaces: { seq: 1, reason: "sent_back" },
        }),
        session,
      );
    }
    for (const session of sessions) {
      const r = await t.ui(
        "GET",
        `/sessions/${session}/actions/2/earlier-versions`,
      );
      const { versions } = r.body as unknown as { versions: Version[] };
      expect(shownAt(versions, "a")).toEqual([`${session} の一`]);
    }
  });

  it("does not find in a session a number that only another session has", async () => {
    const t = await threeVersions();
    await t.agent.turn({ workspace: "o/r" }, "other");
    expect(
      await t.ui("GET", "/sessions/other/actions/3/earlier-versions"),
    ).toMatchObject({ status: 404, body: { error: "action_not_found" } });
  });

  it("refuses an unknown session, action or request, a wrong seq and a method other than GET", async () => {
    const t = await threeVersions();
    expect(
      await t.ui("GET", `/sessions/none/actions/1/earlier-versions`),
    ).toMatchObject({ status: 404, body: { error: "session_not_found" } });
    expect(await earlier(t, "actions/9")).toMatchObject({
      status: 404,
      body: { error: "action_not_found" },
    });
    expect(await earlier(t, "user-requests/1")).toMatchObject({
      status: 404,
      body: { error: "user_request_not_found" },
    });
    expect(await earlier(t, "actions/0")).toMatchObject({
      status: 400,
      body: { field: "seq" },
    });
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/earlier-versions`, {}),
    ).toMatchObject({ status: 405, body: { error: "method_not_allowed" } });
  });
});

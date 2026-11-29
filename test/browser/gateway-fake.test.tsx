import { describe, expect, it, vi } from "vitest";
import * as api from "../../apps/ui/client/src/api";
import {
  deletedTermIds,
  fakeState,
  holdWrites,
  newServer,
  savedChoice,
  savedDone,
  savedTermIds,
  seedHistory,
} from "./gateway-fake";
import { action, chainOf, request, term } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const loads = (src: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image();
    img.addEventListener("load", () => {
      resolve(true);
    });
    img.addEventListener("error", () => {
      resolve(false);
    });
    img.src = src;
  });

const chain = () =>
  chainOf("action", {
    seqs: [1, 2, 3],
    versions: [
      [
        { key: "a", body: "a1" },
        { key: "b", title: "B", body: "b1" },
      ],
      [
        { key: "a", body: "a1" },
        { key: "b", title: "B", body: "b2" },
        { key: "c", body: "c1" },
      ],
      [
        { key: "a", body: "a1" },
        { key: "c", body: "c1" },
      ],
    ],
    comparedWith: 2,
    seenThrough: 2,
    changed: ["c"],
    changedSinceSeen: [],
    olderCards: ["a"],
    removed: [{ key: "b", removedIn: 3, after: "a", label: "B" }],
  });

const idsOfKey = (key: string) =>
  chain().history.cards.find((c) => c.key === key)?.card_ids;

describe("chainOf", () => {
  it("同じ key で、直前の版と title・body が同じなら同じ card_id、違えば新しい card_id を振る", () => {
    const [a1, a2, a3] = idsOfKey("a") ?? [];
    const [b1, b2, b3] = idsOfKey("b") ?? [];
    expect(a1).toBe(a2);
    expect(a2).toBe(a3);
    expect(b1).not.toBe(b2);
    expect(b3).toBeNull();
  });

  it("鎖の途中の版で中身が変わって、あとの版で元の中身に戻ったカードには、新しい card_id を振る", () => {
    const { history } = chainOf("action", {
      seqs: [1, 2, 3],
      versions: [
        [{ key: "a", body: "a1" }],
        [{ key: "a", body: "a2" }],
        [{ key: "a", body: "a1" }],
      ],
    });
    const ids = history.cards[0]?.card_ids ?? [];
    expect(new Set(ids).size).toBe(3);
  });

  it("前の版に無かった key のカードには、中身が同じでも、新しい card_id を振る", () => {
    const { history } = chainOf("action", {
      seqs: [1, 2, 3],
      versions: [
        [{ key: "a", body: "a1" }],
        [{ key: "b", body: "b1" }],
        [{ key: "a", body: "a1" }],
      ],
    });
    const ids = history.cards.find((c) => c.key === "a")?.card_ids ?? [];
    expect(ids[0]).not.toBe(ids[2]);
  });

  it("seed に書いた key を、この版の card_id に置き換えて、画面に渡す項目にする", () => {
    const { fields } = chain();
    const idOf = (key: string) =>
      fields.cards.find((c) => c.key === key)?.card_id;
    expect(fields.changed_since_seen).toEqual([]);
    expect(fields.older_cards).toEqual([idOf("a")]);
    expect(fields.cards.map((c) => [c.key, c.changed])).toEqual([
      ["a", false],
      ["c", true],
    ]);
    expect(fields.chain).toEqual([1, 2, 3]);
    expect([fields.seen_through, fields.compared_with]).toEqual([2, 2]);
  });

  it("外したカードを、seed に書いた順のまま、removed_cards にする", () => {
    const { fields } = chainOf("action", {
      seqs: [1, 2, 3],
      versions: [
        [
          { key: "a", body: "a1" },
          { key: "x", body: "x1" },
          { key: "y", body: "y1" },
        ],
        [{ key: "a", body: "a1" }],
        [{ key: "a", body: "a1" }],
      ],
      removed: [
        { key: "y", removedIn: 2, after: "a" },
        { key: "x", removedIn: 2, after: "a", label: "X" },
      ],
    });
    expect(fields.removed_cards).toEqual([
      { key: "y", removed_in: 2, after: "a" },
      { key: "x", label: "X", removed_in: 2, after: "a" },
    ]);
  });

  it("履歴は、この版のカード・外したカードの順に、版ごとの card_id（無い版は null）を並べ、同じ card_id の中身を1回だけ返す", () => {
    const { history } = chain();
    expect(history.seqs).toEqual([1, 2, 3]);
    expect(
      history.cards.map((c) => [c.key, c.card_ids.map((id) => id !== null)]),
    ).toEqual([
      ["a", [true, true, true]],
      ["c", [false, true, true]],
      ["b", [true, true, false]],
    ]);
    expect(new Set(history.contents.map((c) => c.card_id)).size).toBe(
      history.contents.length,
    );
    expect(new Set(history.contents.map((c) => c.card_id))).toEqual(
      new Set(
        history.cards.flatMap((c) => c.card_ids).filter((id) => id !== null),
      ),
    );
  });

  it("形の外れた seed は、throw する", () => {
    const base = {
      seqs: [1, 2],
      versions: [
        [
          { key: "a", body: "a1" },
          { key: "b", body: "b1" },
        ],
        [{ key: "a", body: "a1" }],
      ],
    };
    expect(() => chainOf("action", { ...base, seqs: [1] })).toThrow("同じ長さ");
    expect(() => chainOf("action", { ...base, changed: ["b"] })).toThrow(
      "この版に無い",
    );
    expect(() =>
      chainOf("action", { ...base, changedSinceSeen: ["z"] }),
    ).toThrow("この版に無い");
    expect(() => chainOf("action", { ...base, olderCards: ["b"] })).toThrow(
      "この版に無い",
    );
    expect(() => chainOf("action", { ...base, comparedWith: 9 })).toThrow(
      "seqs に無い",
    );
    expect(() =>
      chainOf("action", {
        ...base,
        removed: [{ key: "a", removedIn: 2, after: null }],
      }),
    ).toThrow("この版にある");
    expect(() =>
      chainOf("action", {
        ...base,
        removed: [{ key: "z", removedIn: 2, after: null }],
      }),
    ).toThrow("どの版にも無い");
    expect(() =>
      chainOf("action", {
        ...base,
        removed: [{ key: "b", removedIn: 9, after: null }],
      }),
    ).toThrow("seqs に無い");
  });
});

describe("gateway の Fake の道具", () => {
  it("入れた履歴を読み戻し、入れていないものは 404 で失敗する", async () => {
    const { fields, history } = chain();
    fakeState.server = newServer({ actions: [action(3, fields)] });
    seedHistory(fakeState.server, "action", 3, history);
    expect(await api.loadCardHistory("s1", "action", 3)).toEqual(history);
    await expect(api.loadCardHistory("s1", "action", 4)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("failing に入れた card-history は 500 で失敗する", async () => {
    fakeState.server = newServer();
    seedHistory(fakeState.server, "action", 3, chain().history);
    fakeState.server.failing.add("loadCardHistory");
    await expect(api.loadCardHistory("s1", "action", 3)).rejects.toMatchObject({
      status: 500,
    });
  });

  it("読める画像の URL は読み込め、読めない画像の URL は読み込めない", async () => {
    fakeState.server = newServer({
      brokenImages: ["bad"],
      imageSizes: { wide: { width: 80, height: 20 } },
    });
    expect(await loads(api.imageUrl("s1", "ok"))).toBe(true);
    expect(await loads(api.imageUrl("s1", "bad"))).toBe(false);
    const img = new Image();
    img.src = api.imageUrl("s1", "wide");
    await img.decode();
    expect([img.naturalWidth, img.naturalHeight]).toEqual([80, 20]);
  });

  it("止めたコメントの書き込みは、解いたあとで保存される", async () => {
    fakeState.server = newServer({ actions: [action(9)] });
    const release = holdWrites(fakeState.server);
    const posted = api.postComment("s1", "action", 9, "止める", null);
    await Promise.resolve();
    expect(fakeState.server.actions[0]?.comments).toEqual([]);
    release();
    await posted;
    expect(fakeState.server.actions[0]?.comments.map((c) => c.text)).toEqual([
      "止める",
    ]);
  });

  it("止める関数を渡した書き込みだけを止め、渡さない書き込みは止めない", async () => {
    fakeState.server = newServer({
      actions: [action(1)],
      requests: [request(5)],
    });
    const release = holdWrites(fakeState.server, ["putDone"]);
    const done = api.putDone("s1", 5, true);
    await api.putChoice("s1", 1, "ok");
    expect(savedChoice(fakeState.server, 1)).toBe("ok");
    expect(savedDone(fakeState.server, 5)).toEqual({ key: null, kind: null });
    release();
    await done;
    expect(savedDone(fakeState.server, 5)).toEqual({
      key: null,
      kind: "completed",
    });
  });

  it("「やった」は、押した選択肢のキーと kind を保存し、done が false なら両方を null に戻す", async () => {
    const choices = [
      {
        key: "no",
        label: "やめる",
        kind: "withdrawn" as const,
        reason: "sent_back" as const,
        recommended: false,
      },
    ];
    fakeState.server = newServer({ requests: [request(5, { choices })] });
    await api.putDone("s1", 5, true, "no");
    expect(savedDone(fakeState.server, 5)).toEqual({
      key: "no",
      kind: "withdrawn",
    });
    await api.putDone("s1", 5, false);
    expect(savedDone(fakeState.server, 5)).toEqual({ key: null, kind: null });
  });

  it("「やった」に、選択肢に無いキーを渡すと 400 で失敗し、何も保存しない", async () => {
    fakeState.server = newServer({ requests: [request(5)] });
    await expect(api.putDone("s1", 5, true, "nothing")).rejects.toMatchObject({
      status: 400,
    });
    expect(savedDone(fakeState.server, 5)).toEqual({ key: null, kind: null });
  });

  it("消した説明は残りの一覧から外れ、戻すと一覧に戻る。無い id は 404 で失敗する", async () => {
    fakeState.server = newServer({
      terms: [term(1, "語", "説明1"), term(2, "語", "説明2")],
    });
    await api.deleteTermBody("s1", 1);
    expect(savedTermIds(fakeState.server)).toEqual([2]);
    expect(deletedTermIds(fakeState.server)).toEqual([1]);
    await api.restoreTermBody("s1", 1);
    expect(savedTermIds(fakeState.server)).toEqual([1, 2]);
    expect(deletedTermIds(fakeState.server)).toEqual([]);
    await expect(api.deleteTermBody("s1", 9)).rejects.toMatchObject({
      status: 404,
    });
  });
});

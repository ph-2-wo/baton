import { describe, expect, it } from "vitest";
import {
  ACTION_CARD_LIMITS,
  CARD_LIMITS,
  DIFF_LIMITS,
  TEXT_LIMITS,
} from "../shared/model/limits";
import { IMAGE_BYTES, setup, text } from "./helpers";

describe("text card limits", () => {
  it("does not warn about a text card of exactly TEXT_LIMITS.warn characters", async () => {
    const { turn, register } = setup();
    await turn();
    expect(
      (
        await register("ok", {
          cards: [text("a", "あ".repeat(TEXT_LIMITS.warn))],
        })
      ).body,
    ).not.toHaveProperty("warning");
  });

  it("registers a text card over TEXT_LIMITS.warn with a warning naming the card and its length", async () => {
    const { turn, register } = setup();
    await turn();
    const long = text("long", "あ".repeat(TEXT_LIMITS.warn + 1));
    expect(
      await register("long", { cards: [text("a", "x"), long] }),
    ).toMatchObject({
      ok: true,
      body: {
        warning: {
          long_cards: [{ key: "long", index: 0, length: TEXT_LIMITS.warn + 1 }],
        },
      },
    });
  });

  it("does not warn again about a long text card sent unchanged in a replacement", async () => {
    const { turn, register } = setup();
    await turn();
    const long = text("long", "あ".repeat(TEXT_LIMITS.warn + 1));
    await register("long", { cards: [long] });
    const again = await register("long", {
      cards: [long],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(again.ok).toBe(true);
    expect(again.body).not.toHaveProperty("warning");
  });

  it("does not warn about mermaid cards of any length", async () => {
    const { turn, register } = setup();
    await turn();
    const m = {
      key: "m",
      part: "mermaid",
      body: "x".repeat(TEXT_LIMITS.warn + 1),
    };
    expect((await register("m", { cards: [m] })).body).not.toHaveProperty(
      "warning",
    );
  });

  it("names each long text part by its card key and its index in the parts", async () => {
    const { turn, register } = setup();
    await turn();
    const long = { part: "text", body: "あ".repeat(TEXT_LIMITS.warn + 1) };
    const card = {
      key: "c",
      parts: [
        { part: "text", body: "短い" },
        long,
        { part: "quantity", view: "bars", items: [{ label: "a", value: 1 }] },
        long,
      ],
    };
    expect(await register("long", { cards: [card] })).toMatchObject({
      ok: true,
      body: {
        warning: {
          long_cards: [
            { key: "c", index: 1, length: TEXT_LIMITS.warn + 1 },
            { key: "c", index: 3, length: TEXT_LIMITS.warn + 1 },
          ],
        },
      },
    });
  });
});

describe("card parts", () => {
  it("registers a card of a title and several parts, and returns it in the same form with the kinds of its parts", async () => {
    const { turn, register, upload, detail } = setup();
    await turn();
    const { image_id } = await upload(IMAGE_BYTES.png, "image/png");
    const card = {
      key: "why",
      title: "なぜ",
      parts: [
        { part: "text", body: "理由" },
        {
          part: "image",
          images: [{ image_id, caption: "今の画面" }, { image_id }],
        },
        { part: "diff", file: "a.ts", diff: "+x" },
      ],
    };
    expect(await register("a", { cards: [card] })).toMatchObject({
      ok: true,
      body: { cards: [{ key: "why", card_id: 1, changed: true }] },
    });
    expect((await detail(1)).cards).toEqual([
      {
        key: "why",
        card_id: 1,
        parts: ["text", "image", "diff"],
        label: "なぜ",
        changed: true,
        content: { title: "なぜ", parts: card.parts },
      },
    ]);
  });

  it("refuses an image_id that another session uploaded, with 400 naming the image", async () => {
    const { agent, turn, register, upload } = setup();
    await turn();
    await agent.turn({ workspace: "o/r" }, "session_other");
    const { image_id } = await upload(
      IMAGE_BYTES.png,
      "image/png",
      "session_other",
    );
    const cards = [
      { key: "pic", parts: [{ part: "image", images: [{ image_id }] }] },
    ];
    expect(await register("a", { cards })).toMatchObject({
      status: 400,
      body: {
        error: "invalid_value",
        field: "cards[0].parts[0].images[0].image_id",
      },
    });
  });

  it("registers an image of a source_url as written without an upload, and still checks the image_id next to it", async () => {
    const { turn, register, detail } = setup();
    await turn();
    const images = [
      { source_url: "https://img.example.test/a.png", caption: "外" },
    ];
    const cards = [{ key: "pic", parts: [{ part: "image", images }] }];
    expect(await register("a", { cards })).toMatchObject({ ok: true });
    expect((await detail(1)).cards).toMatchObject([
      { parts: ["image"], content: { parts: [{ part: "image", images }] } },
    ]);
    const missing = "0".repeat(32);
    expect(
      await register("b", {
        cards: [
          {
            key: "pic",
            parts: [
              { part: "image", images: [...images, { image_id: missing }] },
            ],
          },
        ],
      }),
    ).toMatchObject({
      status: 400,
      body: { field: "cards[0].parts[0].images[1].image_id" },
    });
  });

  it("registers a quantity part and returns it in the same form, and rejects a malformed one with 400 naming the item and recording nothing", async () => {
    const { turn, register, detail, raw } = setup();
    await turn();
    const quantity = {
      part: "quantity",
      view: "bars",
      unit: "字",
      items: [
        { label: "p50", value: 241 },
        { label: "最大", value: 1269, tone: "key" },
      ],
      marks: [{ label: "例", value: 691 }],
    };
    const card = {
      key: "len",
      title: "長さ",
      parts: [{ part: "text", body: "本文の字数" }, quantity],
    };
    expect(await register("a", { cards: [card] })).toMatchObject({
      ok: true,
    });
    expect((await detail(1)).cards).toEqual([
      {
        key: "len",
        card_id: 1,
        parts: ["text", "quantity"],
        label: "長さ",
        changed: true,
        content: { title: "長さ", parts: card.parts },
      },
    ]);
    const bad = { ...quantity, items: [{ label: "p50", value: "241" }] };
    expect(
      await register("b", { cards: [{ key: "len", parts: [bad] }] }),
    ).toMatchObject({
      status: 400,
      body: {
        error: "invalid_value",
        field: "cards[0].parts[0].items[0].value",
      },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 1,
    });
  });

  it("registers a map part and returns it in the same form, and rejects a malformed one with 400 naming the field and recording nothing", async () => {
    const { turn, register, detail, raw } = setup();
    await turn();
    const route = {
      part: "map",
      mode: "directions",
      origin: "渋谷駅",
      destination: "東京タワー",
      travelmode: "walking",
    };
    const card = {
      key: "go",
      title: "行き方",
      parts: [{ part: "map", mode: "place", q: "東京タワー" }, route],
    };
    expect(await register("a", { cards: [card] })).toMatchObject({
      ok: true,
    });
    expect((await detail(1)).cards).toEqual([
      {
        key: "go",
        card_id: 1,
        parts: ["map", "map"],
        label: "行き方",
        changed: true,
        content: { title: "行き方", parts: card.parts },
      },
    ]);
    const bad = { ...route, travelmode: "flying" };
    expect(
      await register("b", { cards: [{ key: "go", parts: [bad] }] }),
    ).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "cards[0].parts[0].travelmode" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 1,
    });
  });

  it("keeps a card sent in the old form the same card when it is sent again in the new form with the same content", async () => {
    const { turn, register } = setup();
    await turn();
    await register("a", { cards: [text("why", "理由", "なぜ")] });
    const r = await register("a2", {
      cards: [
        { key: "why", title: "なぜ", parts: [{ part: "text", body: "理由" }] },
      ],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(r).toMatchObject({
      ok: true,
      body: { cards: [{ key: "why", card_id: 1, changed: false }] },
    });
  });

  it("counts the diff parts of the cards kept from the previous version against the limit", async () => {
    const { turn, register } = setup();
    await turn();
    const diff = { part: "diff", file: "f", diff: "+x" };
    await register("a", {
      cards: [
        {
          key: "d",
          parts: Array.from({ length: DIFF_LIMITS.count }, () => diff),
        },
      ],
    });
    const r = await register("a2", {
      cards: [{ key: "e", parts: [diff] }],
      order: ["d", "e"],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(r).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "cards" },
    });
  });

  it("rejects an image_id that was not uploaded, naming where it is, and records nothing", async () => {
    const { turn, register, registerRequest, upload, raw } = setup();
    await turn();
    const { image_id } = await upload(IMAGE_BYTES.png, "image/png");
    const missing = "0".repeat(32);
    const cards = [
      text("why", "理由"),
      {
        key: "img",
        parts: [
          { part: "image", images: [{ image_id }, { image_id: missing }] },
        ],
      },
    ];
    expect(await register("a", { cards })).toMatchObject({
      status: 400,
      body: {
        error: "invalid_value",
        field: "cards[1].parts[0].images[1].image_id",
      },
    });
    expect(await registerRequest("r", { cards })).toMatchObject({
      status: 400,
      body: { field: "cards[1].parts[0].images[1].image_id" },
    });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM items").get()).toEqual({
      n: 0,
    });
  });
});

describe("action card limits", () => {
  const cardsOf = (n: number, prefix = "c") =>
    Array.from({ length: n }, (_, i) => text(`${prefix}${i}`, `body ${i}`));

  it("does not warn at ACTION_CARD_LIMITS.warn cards, warns above it with the count, and rejects above ACTION_CARD_LIMITS.max with advice", async () => {
    const { turn, register } = setup();
    await turn();
    expect(
      (await register("ok", { cards: cardsOf(ACTION_CARD_LIMITS.warn) })).body,
    ).not.toHaveProperty("warning");
    expect(
      (await register("warn", { cards: cardsOf(ACTION_CARD_LIMITS.warn + 1) }))
        .body,
    ).toMatchObject({
      warning: { action_cards: ACTION_CARD_LIMITS.warn + 1 },
    });
    const over = await register("over", {
      cards: cardsOf(ACTION_CARD_LIMITS.max + 1),
    });
    expect(over).toMatchObject({ status: 400, body: { field: "cards" } });
    expect(JSON.stringify(over.body)).toMatch(/split the action by topic/u);
  });

  it("counts the cards carried over by a replacement", async () => {
    const { turn, register } = setup();
    await turn();
    await register("a1", { cards: cardsOf(ACTION_CARD_LIMITS.max) });
    const replaces = { seq: 1, reason: "sent_back" };
    expect(
      await register("a2", { cards: [text("extra", "x")], replaces }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    const r = await register("a2", {
      cards: [text("extra", "x")],
      order: [...cardsOf(ACTION_CARD_LIMITS.max).map((c) => c.key), "extra"],
      replaces,
    });
    expect(r).toMatchObject({ status: 400, body: { field: "order" } });
    const ok = await register("a2", {
      cards: [text("c0", "直した")],
      replaces,
    });
    expect(ok.body).toMatchObject({
      warning: { action_cards: ACTION_CARD_LIMITS.max },
    });
  });

  it("keeps CARD_LIMITS.count for a request, without a warning", async () => {
    const { turn, agent } = setup();
    await turn();
    const post = (n: number) =>
      agent.registerRequest({
        title: "r",
        cards: cardsOf(n),
      });
    expect((await post(CARD_LIMITS.count)).body).not.toHaveProperty("warning");
    expect(await post(CARD_LIMITS.count + 1)).toMatchObject({
      status: 400,
      body: { field: "cards" },
    });
  });
});

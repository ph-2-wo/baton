// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import {
  CARD_NAME_EXCERPT,
  cardName,
  type CardContent,
} from "../shared/model/card";
import {
  ACTION_CARD_LIMITS,
  CARD_LIMITS,
  DIFF_LIMITS,
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  TEXT_LIMITS,
} from "../shared/model/limits";
import { parseUserRequestRegistration } from "../shared/model/parse";
import { ID, ID2, parsedBase, field, text, withCards } from "./model-fixtures";

describe("parseRegisterRequest", () => {
  describe("cards", () => {
    it("accepts cards of a title and parts of any kinds in the given order", () => {
      const cards = [
        {
          key: "why",
          title: "なぜ",
          parts: [
            { part: "text", body: "本文\n2行目" },
            {
              part: "image",
              images: [{ image_id: ID, caption: "前" }, { image_id: ID2 }],
            },
            { part: "diff", file: "a.ts", diff: " a\n-b\n+c\n" },
            { part: "text", body: "続き" },
          ],
        },
        {
          key: "flow",
          parts: [{ part: "mermaid", body: "flowchart LR\n A --> B" }],
        },
      ];
      expect(withCards(cards)).toEqual({
        ok: true,
        value: { ...parsedBase, cards },
      });
    });

    it("turns a card in the old form (one part per card) into a card of that one part, lifting the title of text and mermaid to the card", () => {
      const cards = [
        { key: "why", part: "text", title: "なぜ", body: "本文\n2行目" },
        { key: "plain", part: "text", body: "本文だけ" },
        { key: "api", part: "diff", file: "a.ts", diff: " a\n-b\n+c\n" },
        {
          key: "flow",
          part: "mermaid",
          title: "流れ",
          body: "flowchart LR\n A --> B",
        },
      ];
      expect(withCards(cards)).toEqual({
        ok: true,
        value: {
          ...parsedBase,
          cards: [
            {
              key: "why",
              title: "なぜ",
              parts: [{ part: "text", body: "本文\n2行目" }],
            },
            { key: "plain", parts: [{ part: "text", body: "本文だけ" }] },
            {
              key: "api",
              parts: [{ part: "diff", file: "a.ts", diff: " a\n-b\n+c\n" }],
            },
            {
              key: "flow",
              title: "流れ",
              parts: [{ part: "mermaid", body: "flowchart LR\n A --> B" }],
            },
          ],
        },
      });
    });

    it("rejects a malformed card or part in the new form, naming the item", () => {
      const card = (extra: Record<string, unknown>) =>
        withCards([
          { key: "why", parts: [{ part: "text", body: "b" }], ...extra },
        ]);
      const parts = (...p: unknown[]) => withCards([{ key: "why", parts: p }]);
      expect(field(card({ key: "Why" }))).toBe("cards[0].key");
      expect(field(card({ title: "a\nb" }))).toBe("cards[0].title");
      expect(field(card({ part: "text" }))).toBe("cards[0].part");
      expect(field(parts())).toBe("cards[0].parts");
      expect(field(withCards([{ key: "why", parts: "x" }]))).toBe(
        "cards[0].parts",
      );
      expect(field(parts({ part: "text", body: "" }))).toBe(
        "cards[0].parts[0].body",
      );
      expect(
        field(parts({ part: "text", body: "b" }, { part: "video", body: "b" })),
      ).toBe("cards[0].parts[1].part");
      expect(field(parts({ part: "diff", file: "f", diff: "@@ x" }))).toBe(
        "cards[0].parts[0].diff",
      );
      expect(field(parts({ part: "mermaid", body: "x", file: "f" }))).toBe(
        "cards[0].parts[0].file",
      );
      expect(
        field(parts({ part: "image", images: [{ image_id: "nope" }] })),
      ).toBe("cards[0].parts[0].images[0].image_id");
      expect(
        field(
          parts({ part: "image", images: [{ image_id: ID, caption: "" }] }),
        ),
      ).toBe("cards[0].parts[0].images[0].caption");
      expect(field(parts({ part: "image", images: [] }))).toBe(
        "cards[0].parts[0].images",
      );
    });

    it("accepts an image of an image_id or of a source_url, in one part and in the given order, and takes exactly one of them per image", () => {
      const URL = "https://img.example.test/a.png?x=1";
      const images = [
        { source_url: URL, caption: "外" },
        { image_id: ID },
        { source_url: URL },
      ];
      const cards = [{ key: "why", parts: [{ part: "image", images }] }];
      expect(withCards(cards)).toEqual({
        ok: true,
        value: { ...parsedBase, cards },
      });
      const at = (image: Record<string, unknown>) =>
        withCards([
          { key: "why", parts: [{ part: "image", images: [image] }] },
        ]);
      expect(at({ image_id: ID, source_url: URL })).toMatchObject({
        ok: false,
        field: "cards[0].parts[0].images[0]",
        message: expect.stringMatching(/exactly one of image_id/u),
      });
      expect(at({ caption: "c" })).toMatchObject({
        ok: false,
        field: "cards[0].parts[0].images[0]",
      });
    });

    it("rejects a source_url that is not a string or not an acceptable URL, naming the field", () => {
      const bad = (url: unknown) =>
        field(
          withCards([
            {
              key: "why",
              parts: [{ part: "image", images: [{ source_url: url }] }],
            },
          ]),
        );
      for (const v of [
        1,
        "",
        "not a url",
        "http://img.example.test/a.png",
        "https://127.0.0.1/a.png",
        "https://[::1]/a.png",
        "https://img.example.test:8443/a.png",
        "https://user@img.example.test/a.png",
        `https://img.example.test/${"a".repeat(IMAGE_RELAY_LIMITS.urlMax)}`,
      ]) {
        expect(bad(v)).toBe("cards[0].parts[0].images[0].source_url");
      }
    });

    it("tells an image url to be sent as source_url", () => {
      const r = withCards([
        {
          key: "why",
          parts: [
            {
              part: "image",
              images: [{ url: "https://a.example.test/a.png" }],
            },
          ],
        },
      ]);
      expect(r).toMatchObject({
        ok: false,
        field: "cards[0].parts[0].images[0].url",
        message: expect.stringMatching(/source_url/u),
      });
    });

    it("tells a part's title to go on the card, and an image path to be uploaded as an image_id", () => {
      const r = withCards([
        { key: "why", parts: [{ part: "text", title: "t", body: "b" }] },
      ]);
      expect(r).toMatchObject({ ok: false, field: "cards[0].parts[0].title" });
      expect(r.ok ? "" : r.message).toMatch(/card's title/u);
      const p = withCards([
        { key: "why", parts: [{ part: "image", images: [{ path: "a.png" }] }] },
      ]);
      expect(p).toMatchObject({
        ok: false,
        field: "cards[0].parts[0].images[0].path",
      });
      expect(p.ok ? "" : p.message).toMatch(/image_upload_create/u);
    });

    it("names the first of several unknown fields of a card or a part, in the order they were sent", () => {
      const part = (p: Record<string, unknown>) =>
        withCards([{ key: "why", parts: [{ part: "text", body: "b", ...p }] }]);
      expect(part({ color: "r", size: 1 })).toEqual({
        ok: false,
        field: "cards[0].parts[0].color",
        message: "unknown field: color",
      });
      expect(part({ size: 1, color: "r" })).toEqual({
        ok: false,
        field: "cards[0].parts[0].size",
        message: "unknown field: size",
      });
      expect(part({ color: "r", title: "t" })).toEqual({
        ok: false,
        field: "cards[0].parts[0].color",
        message: "unknown field: color",
      });
      const card = (c: Record<string, unknown>) =>
        withCards([{ key: "why", parts: [{ part: "text", body: "b" }], ...c }]);
      expect(card({ color: "r", size: 1 })).toEqual({
        ok: false,
        field: "cards[0].color",
        message: "unknown field: color",
      });
      expect(card({ size: 1, color: "r" })).toEqual({
        ok: false,
        field: "cards[0].size",
        message: "unknown field: size",
      });
      const legacy = (c: Record<string, unknown>) =>
        withCards([{ key: "why", part: "text", body: "b", ...c }]);
      expect(legacy({ color: "r", size: 1 })).toEqual({
        ok: false,
        field: "cards[0].color",
        message: "unknown field: color",
      });
      expect(legacy({ size: 1, color: "r" })).toEqual({
        ok: false,
        field: "cards[0].size",
        message: "unknown field: size",
      });
    });

    it("limits a text part, a diff part and the images of an image part like the cards in the old form", () => {
      const parts = (...p: unknown[]) => withCards([{ key: "why", parts: p }]);
      expect(
        field(parts({ part: "text", body: "あ".repeat(TEXT_LIMITS.max) })),
      ).toBe("ok");
      expect(
        field(
          parts(
            { part: "text", body: "b" },
            { part: "text", body: "あ".repeat(TEXT_LIMITS.max + 1) },
          ),
        ),
      ).toBe("cards[0].parts[1].body");
      const lines = (n: number) =>
        Array.from({ length: n }, () => "+x").join("\n");
      expect(
        field(
          parts({ part: "diff", file: "f", diff: lines(DIFF_LIMITS.lines) }),
        ),
      ).toBe("ok");
      expect(
        field(
          parts({
            part: "diff",
            file: "f",
            diff: lines(DIFF_LIMITS.lines + 1),
          }),
        ),
      ).toBe("cards[0].parts[0].diff");
      const images = (n: number) => ({
        part: "image",
        images: Array.from({ length: n }, () => ({ image_id: ID })),
      });
      expect(field(parts(images(IMAGE_LIMITS.perPart)))).toBe("ok");
      expect(field(parts(images(IMAGE_LIMITS.perPart + 1)))).toBe(
        "cards[0].parts[0].images",
      );
    });

    it("counts the diff parts of all the cards against the limit of diffs", () => {
      const diff = { part: "diff", file: "f", diff: "+x" };
      const cards = (n: number) => [
        { key: "a", parts: Array.from({ length: n - 1 }, () => diff) },
        { key: "b", part: "diff", file: "f", diff: "+x" },
      ];
      expect(field(withCards(cards(DIFF_LIMITS.count)))).toBe("ok");
      expect(field(withCards(cards(DIFF_LIMITS.count + 1)))).toBe("cards");
    });

    it("rejects a malformed card, naming the item", () => {
      expect(field(withCards([{ key: "Why", part: "text", body: "b" }]))).toBe(
        "cards[0].key",
      );
      expect(field(withCards([{ key: "why", part: "image", body: "b" }]))).toBe(
        "cards[0].part",
      );
      expect(field(withCards([{ key: "why", part: "text", body: "" }]))).toBe(
        "cards[0].body",
      );
      expect(
        field(
          withCards([{ key: "why", part: "text", title: "a\nb", body: "b" }]),
        ),
      ).toBe("cards[0].title");
      expect(
        field(withCards([{ key: "why", part: "text", body: "b", file: "f" }])),
      ).toBe("cards[0].file");
      expect(
        field(withCards([{ key: "d", part: "diff", file: "", diff: "+x" }])),
      ).toBe("cards[0].file");
      expect(field(withCards([text("a"), text("a")]))).toBe("cards[1].key");
      expect(field(withCards("x"))).toBe("cards");
    });

    it("requires each non-empty diff line to start with a space, + or -, and limits its lines", () => {
      expect(
        field(
          withCards([
            { key: "d", part: "diff", file: "f", diff: "@@ -1 +1 @@\n+x" },
          ]),
        ),
      ).toBe("cards[0].diff");
      expect(
        field(
          withCards([{ key: "d", part: "diff", file: "f", diff: " a\n\n+b" }]),
        ),
      ).toBe("ok");
      const lines = (n: number) =>
        Array.from({ length: n }, () => "+x").join("\n");
      expect(
        field(
          withCards([
            {
              key: "d",
              part: "diff",
              file: "f",
              diff: `${lines(DIFF_LIMITS.lines)}\n`,
            },
          ]),
        ),
      ).toBe("ok");
      expect(
        field(
          withCards([
            {
              key: "d",
              part: "diff",
              file: "f",
              diff: lines(DIFF_LIMITS.lines + 1),
            },
          ]),
        ),
      ).toBe("cards[0].diff");
    });

    it("limits the length of a text card body in characters, and leaves mermaid cards alone", () => {
      const t = (b: string) => ({ key: "t", part: "text", body: b });
      const body = (n: number) => "あ".repeat(n);
      expect(field(withCards([t(body(TEXT_LIMITS.max))]))).toBe("ok");
      expect(field(withCards([t(body(TEXT_LIMITS.max + 1))]))).toBe(
        "cards[0].body",
      );
      expect(
        field(
          withCards([
            { key: "m", part: "mermaid", body: body(TEXT_LIMITS.max + 1) },
          ]),
        ),
      ).toBe("ok");
      expect(field(withCards([t("😀".repeat(TEXT_LIMITS.max))]))).toBe("ok");
    });

    it("limits the number of cards of an action to ACTION_CARD_LIMITS.max, and advises splitting by topic", () => {
      const many = Array.from({ length: ACTION_CARD_LIMITS.max + 1 }, (_, i) =>
        text(`k${i}`),
      );
      expect(field(withCards(many.slice(0, ACTION_CARD_LIMITS.max)))).toBe(
        "ok",
      );
      expect(field(withCards(many))).toBe("cards");
      const r = withCards(many);
      expect(r.ok ? "" : r.message).toMatch(
        /split the action by topic.*type report/u,
      );
    });

    it("tells the limit and the number of cards sent when there are too many", () => {
      const many = (n: number) =>
        Array.from({ length: n }, (_, i) => text(`k${i}`));
      const action = withCards(many(ACTION_CARD_LIMITS.max + 2));
      expect(action.ok ? "" : action.message).toContain(
        `cards must have at most ${ACTION_CARD_LIMITS.max} items (got ${ACTION_CARD_LIMITS.max + 2}); `,
      );
      expect(
        parseUserRequestRegistration({
          title: "t",
          cards: many(CARD_LIMITS.count + 1),
        }),
      ).toEqual({
        ok: false,
        field: "cards",
        message: `cards must have at most ${CARD_LIMITS.count} items (got ${CARD_LIMITS.count + 1})`,
      });
    });

    it("limits the number of diff cards", () => {
      const diffs = Array.from({ length: DIFF_LIMITS.count + 1 }, (_, i) => ({
        key: `d${i}`,
        part: "diff",
        file: "f",
        diff: "+x",
      }));
      expect(field(withCards(diffs.slice(0, DIFF_LIMITS.count)))).toBe("ok");
      expect(field(withCards(diffs))).toBe("cards");
    });
  });
});

describe("cardName", () => {
  const long = "あ".repeat(CARD_NAME_EXCERPT + 5);
  it("names a card by its title, else by the file of a leading diff, else by the head of its first text or mermaid body with whitespace folded and, for text, the Markdown marks and the notation removed", () => {
    const textPart = (body: string) => ({ part: "text" as const, body });
    const diff = (file: string) => ({
      part: "diff" as const,
      file,
      diff: "+a",
    });
    const image = {
      part: "image" as const,
      images: [{ image_id: ID, caption: "画像" }],
    };
    const table: [CardContent, string | undefined][] = [
      [{ title: "題", parts: [textPart("本文")] }, "題"],
      [
        { title: "図", parts: [{ part: "mermaid", body: "flowchart LR" }] },
        "図",
      ],
      [
        { parts: [textPart("  一行目\n\n  二行目   です ")] },
        "一行目 二行目 です",
      ],
      [
        { parts: [{ part: "mermaid", body: "flowchart LR\n A --> B" }] },
        "flowchart LR A --> B",
      ],
      [{ parts: [textPart(long)] }, "あ".repeat(CARD_NAME_EXCERPT)],
      [{ parts: [textPart(`**${long}**`)] }, "あ".repeat(CARD_NAME_EXCERPT)],
      [{ parts: [textPart("**結論。**次へ進む")] }, "結論。次へ進む"],
      [
        { parts: [textPart(":tone[壊れる]{problem} 話 :icon{name=clock}")] },
        "壊れる 話",
      ],
      [
        { parts: [textPart("## 見出し\n\n- 項目1\n- *項目2*")] },
        "見出し 項目1 項目2",
      ],
      [
        { parts: [textPart("`npm test` と [資料](https://x.com) と ~~旧~~")] },
        "npm test と 資料 と 旧",
      ],
      [
        { parts: [textPart("| 列 | 値 |\n| --- | --- |\n| a | 1 |")] },
        "列 値 a 1",
      ],
      [{ parts: [textPart("\\*そのまま\\* と 10:30")] }, "*そのまま* と 10:30"],
      [{ parts: [textPart(" \n ")] }, undefined],
      [{ parts: [diff("a.ts"), textPart("本文")] }, "a.ts"],
      [{ parts: [diff("")] }, undefined],
      [{ parts: [image, diff("a.ts"), textPart("後ろの本文")] }, "後ろの本文"],
      [{ parts: [image] }, undefined],
    ];
    for (const [content, name] of table) {
      expect(cardName(content)).toBe(name);
    }
  });
});

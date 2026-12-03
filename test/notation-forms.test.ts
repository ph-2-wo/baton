// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import {
  parseRegisterRequest,
  parseTermRequest,
  parseUserRequestRegistration,
} from "../shared/model/parse";
import { ID, base } from "./model-fixtures";

const TONE = ":tone[x]{ok}";
const ICON = ":icon{name=clock}";

interface Result {
  ok: boolean;
  field?: string;
  message?: string;
}
const result = (r: Result) =>
  r.ok ? "ok" : { field: r.field, message: r.message };

const action = (over: Record<string, unknown>) =>
  parseRegisterRequest({ ...base, ...over });
const card = (part: unknown, title?: string) =>
  action({
    cards: [
      { key: "k", ...(title === undefined ? {} : { title }), parts: [part] },
    ],
  });
const textBody = (body: string) => card({ part: "text", body });

const lines: [string, string, (v: string) => Result][] = [
  ["title", "title", (v) => action({ title: v })],
  [
    "title of a request",
    "title",
    (v) => parseUserRequestRegistration({ title: v }),
  ],
  ["question", "question", (v) => action({ question: v })],
  [
    "choices[].label",
    "choices[0].label",
    (v) =>
      action({
        choices: [
          { key: "a", label: v, kind: "approved" },
          { key: "b", label: "やめる", kind: "withdrawn", reason: "rejected" },
        ],
      }),
  ],
  [
    "cards[].title",
    "cards[0].title",
    (v) => card({ part: "text", body: "b" }, v),
  ],
  [
    "image caption",
    "cards[0].parts[0].images[0].caption",
    (v) => card({ part: "image", images: [{ image_id: ID, caption: v }] }),
  ],
  [
    "quantity item label",
    "cards[0].parts[0].items[0].label",
    (v) =>
      card({ part: "quantity", view: "bars", items: [{ label: v, value: 1 }] }),
  ],
  [
    "quantity mark label",
    "cards[0].parts[0].marks[0].label",
    (v) =>
      card({
        part: "quantity",
        view: "bars",
        items: [{ label: "a", value: 1 }],
        marks: [{ label: v, value: 1 }],
      }),
  ],
  [
    "quantity unit",
    "cards[0].parts[0].unit",
    (v) =>
      card({
        part: "quantity",
        view: "bars",
        unit: v,
        items: [{ label: "a", value: 1 }],
      }),
  ],
  [
    "diff file",
    "cards[0].parts[0].file",
    (v) => card({ part: "diff", file: v, diff: "+a" }),
  ],
  [
    "legacy diff file",
    "cards[0].file",
    (v) => action({ cards: [{ key: "k", part: "diff", file: v, diff: "+a" }] }),
  ],
  [
    "map q",
    "cards[0].parts[0].q",
    (v) => card({ part: "map", mode: "place", q: v }),
  ],
  [
    "map origin",
    "cards[0].parts[0].origin",
    (v) =>
      card({ part: "map", mode: "directions", origin: v, destination: "B" }),
  ],
  [
    "map destination",
    "cards[0].parts[0].destination",
    (v) =>
      card({ part: "map", mode: "directions", origin: "A", destination: v }),
  ],
  [
    "terms[].term",
    "terms[0].term",
    (v) => action({ terms: [{ term: v, body: "説明" }] }),
  ],
  ["term", "term", (v) => parseTermRequest({ term: v, body: "説明" })],
];

describe("the notation in a single-line field", () => {
  it.each(lines)(
    "rejects :tone[ and :icon{ in %s, saying the notation works only in a body and how to escape it",
    (_name, at, register) => {
      for (const [v, hit] of [
        [`結果 ${TONE}`, ":tone["],
        [`期限 ${ICON}`, ":icon{"],
        [`\\${TONE}`, ":tone["],
      ] as const) {
        expect(result(register(v)), v).toEqual({
          field: at,
          message: String.raw`${at} has ${hit}, but ${at} is shown as written; :tone[text]{tone} and :icon{name=…} work only in a text part's body, on_ok, on_ng and a term's body; move it there, or to show it as plain text there, escape the colon as \:`,
        });
      }
    },
  );

  it.each(lines)(
    "accepts colons that are not the notation in %s",
    (_name, _at, register) => {
      for (const v of ["10:30 から", "key:value", ":tone と書く", "tone[x]"]) {
        expect(register(v).ok, v).toBe(true);
      }
    },
  );
});

describe("miswritten notation in a body", () => {
  const COLON = `${String.raw`; to show it as plain text, escape the colon as \:`}; to show it as code, wrap it in \`\`\` fences`;
  const BRACE = String.raw`; write the tone or the name in the first {}, or to show the { as text, write \{ or put a space before it`;
  const miswritten: [string, string, string, string][] = [
    [
      "an upper-case name",
      "結果 :Tone[x]{ok} です",
      ":Tone[x]{ok} です: write the name in lowercase; write :tone[text]{tone} with one tone of problem, key, ok, unknown",
      COLON,
    ],
    [
      "an upper-case icon name",
      ":ICON{name=clock}",
      ":ICON{name=clock}: write the name in lowercase; write :icon{name=…} with one name of",
      COLON,
    ],
    [
      "a space after the tone name",
      ":tone [x]{ok}",
      ":tone [x]{ok}: write [ or { right after the name, with no space;",
      COLON,
    ],
    [
      "a space after the icon name",
      ":icon {name=clock}",
      ":icon {name=clock}: write [ or { right after the name, with no space;",
      COLON,
    ],
    [
      "a full-width bracket",
      ":tone［x］{ok}",
      ":tone［x］{ok}: write the notation with ASCII : [ ] { }, not full-width ones;",
      COLON,
    ],
    [
      "a full-width colon",
      "：tone[x]{ok}",
      "：tone[x]{ok}: write the notation with ASCII : [ ] { }, not full-width ones;",
      COLON,
    ],
    [
      "a second {}",
      ":tone[x]{problem}{x} の後",
      ":tone[x]{problem}{x}: the notation takes one {} only",
      BRACE,
    ],
    [
      "a second {} after an icon",
      ":icon{name=clock}{x}",
      ":icon{name=clock}{x}: the notation takes one {} only",
      BRACE,
    ],
    [
      "a tone in the text of a tone",
      ":tone[:tone[x]{ok}]{problem}",
      ":tone[:tone[x]{ok}]{problem}: :tone cannot be put in the text of another :tone;",
      COLON,
    ],
  ];

  it.each(miswritten)(
    "rejects %s in a text body, telling how to fix it or show it as text",
    (_name, body, reason, tail) => {
      const r = textBody(body);
      expect(r).toMatchObject({ ok: false, field: "cards[0].parts[0].body" });
      const message = r.ok ? "" : r.message;
      expect(message).toContain(`cards[0].parts[0].body has ${reason}`);
      expect(message.slice(-tail.length)).toBe(tail);
    },
  );

  it.each(miswritten)(
    "rejects %s in on_ok, on_ng and a term's body",
    (_name, body) => {
      expect(action({ on_ok: body })).toMatchObject({
        ok: false,
        field: "on_ok",
      });
      expect(action({ on_ng: body })).toMatchObject({
        ok: false,
        field: "on_ng",
      });
      expect(parseTermRequest({ term: "t", body })).toMatchObject({
        ok: false,
        field: "body",
      });
    },
  );

  it("accepts the miswritten forms written after \\: or in code or a link, and prose that only looks alike", () => {
    for (const body of [
      "\\:Tone[x]{ok} と \\:tone [x]{ok} と \\:tone［x］",
      "`:Tone[x]{ok}` と `:tone[x]{problem}{x}`",
      "```\n:tone [x]{ok}\n：tone[x]\n```",
      ":tone[x]{ok}\\{x}",
      ":tone[x]{ok} {x}",
      "Style:Tone [formal] と 用途：Icon [x]",
      "https://x.com/:Tone[x] と [:Tone[x]](https://x.com)",
    ]) {
      expect(textBody(body).ok, body).toBe(true);
    }
  });
});

describe("link reference definitions in a body", () => {
  it("rejects a definition line, telling how to write the link instead", () => {
    const r = textBody("本文[注1]。\n\n[注1]: 定義の文");
    expect(result(r)).toEqual({
      field: "cards[0].parts[0].body",
      message:
        "cards[0].parts[0].body has [注1]: 定義の文: a link reference definition ([label]: url) shows nothing on the screen; write the link as [text](url), or escape the [ as \\[ to show the line as written",
    });
  });

  it("rejects a definition in on_ok and a term's body too", () => {
    expect(action({ on_ok: "[a]: https://x.com" })).toMatchObject({
      ok: false,
      field: "on_ok",
    });
    expect(
      parseTermRequest({ term: "t", body: "[a]: https://x.com" }),
    ).toMatchObject({ ok: false, field: "body" });
  });

  it("accepts a line whose [ is escaped, an inline link and a footnote", () => {
    for (const body of [
      "\\[注1]: 定義の文",
      "[資料](https://x.com) を見る",
      "本文[^1]\n\n[^1]: 脚注",
    ]) {
      expect(textBody(body).ok, body).toBe(true);
    }
  });
});

describe("bare URLs in a body", () => {
  const U = "https://example.com/docs";
  const FIX = "wrap only the URL in < and >, or write it as [text](url)";
  const NON_ASCII =
    "a bare URL becomes a link up to the next space or <, so one with non-ASCII characters is not accepted";
  const ANGLE =
    "a < before a URL makes a link only when a > closes it and the URL starts with a scheme such as https:// and has no spaces";
  const at = "cards[0].parts[0].body";

  it.each([
    ["Japanese text right after it", `詳しくは ${U}です`, `${U}です`],
    ["a full-width bracket after it", `WCAG（${U}）で、次`, `${U}）で、次`],
    ["a Japanese full stop after it", `詳しくは ${U}。次へ`, `${U}。次へ`],
    ["Japanese text after an ASCII colon", `${U}:説明`, `${U}:説明`],
    ["an emoji after it", `${U}🎉`, `${U}🎉`],
    ["a zero-width space after it", `${U}\u{200B}です`, `${U}\u{200B}です`],
    [
      "a Japanese path with text after it",
      "https://ja.wikipedia.org/wiki/日本を見る",
      "https://ja.wikipedia.org/wiki/日本を見る",
    ],
    [
      "a Japanese path ended by a space",
      "https://ja.wikipedia.org/wiki/日本 を見る",
      "https://ja.wikipedia.org/wiki/日本",
    ],
    [
      "a Japanese domain ended by a space",
      "https://日本語.jp を見る",
      "https://日本語.jp",
    ],
    [
      "Japanese text in the text of a tone",
      `:tone[${U}です]{problem}`,
      `${U}です`,
    ],
    ["Japanese text in a table cell", `| a |\n| - |\n| ${U}です |`, `${U}です`],
  ])(
    "rejects a bare URL with %s, quoting it and telling how to fix it",
    (_name, body, quote) => {
      expect(result(textBody(body))).toEqual({
        field: at,
        message: `${at} has ${quote}: ${NON_ASCII}; ${FIX}`,
      });
    },
  );

  it("tells to add https:// to a bare URL that starts with www.", () => {
    expect(result(textBody("www.example.com/xです"))).toEqual({
      field: at,
      message: `${at} has www.example.com/xです: ${NON_ASCII}; write https:// before www., then ${FIX}`,
    });
  });

  it("rejects a bare URL right after a < that did not make a link", () => {
    expect(result(textBody("<https://example.com/a b>です"))).toEqual({
      field: at,
      message: `${at} has <https://example.com/a: ${ANGLE}; ${FIX}`,
    });
    expect(result(textBody("see <https://example.com/a and more"))).toEqual({
      field: at,
      message: `${at} has <https://example.com/a: ${ANGLE}; ${FIX}`,
    });
    expect(result(textBody("<www.example.com/x>です"))).toEqual({
      field: at,
      message: `${at} has <www.example.com/x>です: ${ANGLE}; write https:// before www., then ${FIX}`,
    });
  });

  it("quotes both ends of a long bare URL", () => {
    const body = `${U}/aaaaaaaaaaaaaaaaaaaa/bbbbbbbbbbです。次の文に続く`;
    const r = textBody(body);
    const message = r.ok ? "" : r.message;
    expect(message).toBe(
      `${at} has https://example.com/…/bbbbbbbbbbです。次の文に続く: ${NON_ASCII}; ${FIX}`,
    );
  });

  it("rejects a bare URL with non-ASCII characters in on_ok, on_ng and a term's body", () => {
    const body = `${U}です`;
    expect(action({ on_ok: body })).toMatchObject({
      ok: false,
      field: "on_ok",
    });
    expect(action({ on_ng: body })).toMatchObject({
      ok: false,
      field: "on_ng",
    });
    expect(parseTermRequest({ term: "t", body })).toMatchObject({
      ok: false,
      field: "body",
    });
  });

  it("accepts ASCII bare URLs, URLs in <> or [](), and URLs in code", () => {
    for (const body of [
      `詳しくは ${U} です。`,
      `詳しくは ${U}\n次の行`,
      `see ${U}.`,
      `${U}: 説明`,
      `(${U}) です`,
      "https://example.com/%E6%97%A5%E6%9C%AC です",
      "https://xn--wgv71a119e.jp/ です",
      "https://en.wikipedia.org/wiki/Foo_(bar) を見る",
      "説明 'www.example.com/a' を見る",
      "連絡はfoo@example.comまで",
      `<${U}>です`,
      "<https://ja.wikipedia.org/wiki/日本>を見る",
      "（<https://example.com/docs>）で、次",
      "<foo@example.com>まで",
      "\\<https://example.com/a と書く",
      "[日本の記事](https://ja.wikipedia.org/wiki/日本)を見る",
      `[文書](${U})です`,
      `[${U}](${U})です`,
      `\`${U}\`です`,
      `\`\`\`\n${U}です\n\`\`\``,
    ]) {
      expect(textBody(body).ok, body).toBe(true);
    }
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";
import {
  parseRegisterRequest,
  parseUserRequestRegistration,
} from "../shared/model/parse";
import { ICONS } from "../shared/notation";
import { LANG } from "../shared/screen-text";
import { base } from "./model-fixtures";
import { TONES, type Tone } from "../shared/tone";
import { Markdown, remarkPlugins } from "../apps/ui/client/src/Markdown";

const before = (src: string) =>
  renderToStaticMarkup(
    createElement(
      ReactMarkdown,
      { remarkPlugins: [remarkGfm, remarkBreaks] },
      src,
    ),
  );
const after = (src: string) =>
  renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins }, src));
const screen = (src: string) =>
  renderToStaticMarkup(createElement(Markdown, { source: src })).replaceAll(
    /<svg[\s\S]*?<\/svg>/gu,
    "<svg/>",
  );

const WJ = "\u{2060}";
const ZWSP = "\u{200B}";
const toneMark = (tone: string, label: string) =>
  `<span class="ic t-${tone}">${ZWSP}<span class="ih" data-tone="${tone}"><span class="tmark t-${tone}" role="img" lang="${LANG}" aria-label="${label}"><svg/></span>${WJ}</span><span class="il">`;
const iconMark = (label: string) =>
  `<span class="ig" role="img" lang="${LANG}" aria-label="${label}"><svg/></span>`;

// plain には、: を含み、remark-directive なら directive として parse される文を置く。
const plain: [string, string][] = [
  ["時刻", "会議は 10:30 から"],
  ["時刻 秒まで", "12:00:59 に実行"],
  ["比", "ratio 1:2 で分ける"],
  ["key:value", "key:value の形"],
  ["A:key", "A:key を押す"],
  ["比:ok", "比:ok を確認"],
  ["key:value[x]", "key:value[x] の形"],
  ["URL 裸", "https://example.com:8080/path?a=b:c を見る"],
  ["URL リンク", "[ドキュメント](https://example.com/a:b)"],
  ["リンク文字にコロン", "[注意:problem です](https://example.com)"],
  ["リンク文字にコロンとブラケット", "[A:ok[x]](https://example.com)"],
  ["std::vector", "std::vector<int> を使う"],
  ["C++ の ::", "a::b::c と ::global"],
  [
    "インラインのコード",
    "`:icon{name=star}` と `:tone[x]{key}` と `key:value`",
  ],
  ["フェンスのコード", "```\n:icon{name=star}\n::leaf\n:::box\n:::\n```"],
  [
    "表のコロン",
    "| 項目 | 値 |\n| :-- | --: |\n| 時刻 | 10:30 |\n| key:value | A:ok |",
  ],
  ["太字の中", "**:problem[壊れる]** と **key:value**"],
  ["行頭の ::", "::note を見る"],
  ["行頭の :: だけ", "::"],
  ["leaf のディレクティブ", "::name[ラベル]{a=b}"],
  ["行頭の ::: だけの行", ":::\n本文"],
  ["container 閉じあり", ":::warning\n中身の **太字**\n:::"],
  ["container 閉じなし", ":::note\n- 項目1\n- 項目2"],
  ["container 空行あり", ":::box\n\n本文\n\n:::"],
  ["container の名前が tone", ":::tone[x]{key}\n本文\n:::"],
  ["leaf の名前が icon", "::icon{name=clock}"],
  ["全角の隣", "結論:ok[通った]です"],
  ["全角コロン", "結論：ok"],
  ["全角括弧の後", "（時刻:30）"],
  ["絵文字のコード風", ":smile: と :+1:"],
  ["id と class の属性", "文:x{#id .cls}末"],
  ["メール", "mailto:a@example.com と a@example.com"],
  ["改行とコロン", "1行目:foo\n2行目 :ok[済み]\n3行目"],
  ["www の隣", "見る:www.example.com と x:y@example.com"],
  ["エスケープ", "\\:tone[文字]{key} と \\:icon{name=clock} は記法にしない"],
  ["ラベルの中のコロン", ":foo[a:bar[b]c]"],
  ["コロンの直後のリンク", "詳細:資料[こちら](https://x.com)"],
  ["英語のコロンの直後のリンク", "see:README[link](https://x.com)"],
  ["リンクの URL の中", "[a](https://x.com/:tone[x]{bad})"],
  ["山括弧の URL の中", "<https://x.com/:icon{name=bad}>"],
  ["裸の URL の中", "https://x.com/:icon{name=bad}"],
];

const plainWithDefinition: [string, string][] = [
  [
    "コロンの直後の参照リンク",
    "see:foo[bar][ref] と see:foo[ref]\n\n[ref]: https://x.com",
  ],
];

const rejected: [string, string][] = [
  ["ラベルの無い :tone", ":tone{key} を付ける"],
  ["空のラベル", ":tone[]{ok} と :tone[ ]{ok}"],
  ["tone の無い :tone", ":tone[文字] だけ"],
  ["tone でない語", ":tone[x]{bogus}"],
  ["tone を class で書く", ":tone[x]{.key}"],
  ["tone を値で書く", ":tone[x]{key=1}"],
  ["tone が 2 つ", ":tone[x]{key ok}"],
  ["許可の外のアイコン", ":icon{name=not-allowed}"],
  ["アイコンにラベル", ":icon[x]{name=star}"],
  ["アイコンに tone", ":icon{name=star tone=ok}"],
  ["name の無いアイコン", ":icon{star}"],
  ["閉じない属性", ":tone[x]{key"],
];

const bare: [string, string][] = [
  ["語としての :tone", "tone は :tone と書く"],
  ["語としての :icon", ":icon だけ"],
];

describe("Markdown notation on the screen", () => {
  it("renders text that is not the notation as before", () => {
    for (const [name, src] of [...plain, ...plainWithDefinition, ...bare]) {
      expect(after(src), name).toBe(before(src));
    }
  });

  it("renders a notation-like form it does not accept as before", () => {
    for (const [name, src] of rejected) {
      expect(after(src), name).toBe(before(src));
    }
  });

  it("renders :tone[text]{tone} as the tone's mark followed by the text, keeping the text around it", () => {
    const labels: Record<Tone, string> = {
      problem: "問題",
      key: "注目",
      ok: "確かめた",
      unknown: "確かめていない",
    };
    for (const tone of TONES) {
      expect(screen(`これは :tone[壊れる]{${tone}} 話`)).toBe(
        `<div class="md"><p>これは ${toneMark(tone, labels[tone])}壊れる</span></span> 話</p></div>`,
      );
    }
  });

  it("keeps the mark and the first character of the text together (no wrap inside the mark, a word joiner after it)", () => {
    expect(screen("結論:tone[通った]{ok}です")).toContain(
      `<span class="ih" data-tone="ok"><span class="tmark t-ok" role="img" lang="${LANG}" aria-label="確かめた"><svg/></span>${WJ}</span><span class="il">通った</span>`,
    );
  });

  it("keeps Markdown and other colons inside the text of :tone", () => {
    expect(screen(":tone[**大事** 10:30 key:value]{key}")).toBe(
      `<div class="md"><p>${toneMark("key", "注目")}<strong>大事</strong> 10:30 key:value</span></span></p></div>`,
    );
  });

  it("renders :icon{name=...} as the icon alone, for every name in ICONS", () => {
    expect(screen("期限 :icon{name=calendar} 11/10")).toBe(
      `<div class="md"><p>期限 ${iconMark("カレンダー")} 11/10</p></div>`,
    );
    for (const name of ICONS) {
      expect(screen(`:icon{name=${name}}`), name).toMatch(
        new RegExp(
          `^<div class="md"><p><span class="ig" role="img" lang="${LANG}" aria-label="[^"]+"><svg/></span></p></div>$`,
          "u",
        ),
      );
    }
  });

  it("renders the notation inside a table, bold text and a list", () => {
    const table = screen(
      "| 項目 | 値 |\n| --- | --- |\n| 結果 | :tone[通った]{ok} |\n| 印 | :icon{name=star} |",
    );
    expect(table).toContain(
      `<td>${toneMark("ok", "確かめた")}通った</span></span></td>`,
    );
    expect(table).toContain(`<td>${iconMark("注目")}</td>`);
    expect(screen("**:tone[壊れる]{problem}**")).toContain(
      `<strong>${toneMark("problem", "問題")}壊れる</span></span></strong>`,
    );
    expect(screen("- :tone[未確認]{unknown}\n- 次")).toContain(
      `<li>${toneMark("unknown", "確かめていない")}未確認</span></span></li>`,
    );
  });
});

describe("Markdown notation on registration", () => {
  const register = (body: string) =>
    parseRegisterRequest({
      ...base,
      cards: [{ key: "why", parts: [{ part: "text", body }] }],
      ok_forecast: "mid",
      need_forecast: "low",
      on_ok: "a",
      on_ng: "b",
    });
  const message = (r: { ok: boolean; message?: string }) =>
    r.ok ? "ok" : r.message;

  it("accepts every form the screen renders as the notation", () => {
    const accepted = [
      ...TONES.map((t) => `:tone[文字]{${t}}`),
      ...ICONS.map((n) => `:icon{name=${n}}`),
      ':tone[**大事** 10:30]{key} と :icon{name="clock"} と :tone[x]{key=""}',
      ":tone[a\nb]{ok}",
      ":tone[x]{\nkey\n}",
      "\\::icon{name=star}",
      ":tone[`npm test`]{ok}",
    ];
    for (const body of accepted) {
      expect(register(body).ok, body).toBe(true);
      expect(screen(body), body).toMatch(/class="(ic t-[a-z]+|ig)"/u);
    }
  });

  it("accepts text that is not the notation", () => {
    for (const [name, body] of [...plain, ...bare]) {
      expect(register(body).ok, name).toBe(true);
    }
    for (const body of [
      "- 項目\n\n  ~~~\n  :icon{name=nope}\n  ~~~",
      "````\n```\n:tone[x]{bad}\n````",
      "``a ` :icon{name=nope}``",
    ]) {
      expect(register(body).ok, body).toBe(true);
    }
  });

  it("rejects an icon name not in ICONS, telling the allowed names", () => {
    const r = register("期限 :icon{name=rocket} です");
    expect(r).toMatchObject({ ok: false, field: "cards[0].parts[0].body" });
    expect(message(r)).toBe(
      `cards[0].parts[0].body has :icon{name=rocket}: rocket is not an icon name; write :icon{name=…} with one name of ${ICONS.join(", ")}; to show it as plain text, escape the colon as \\:; to show it as code, wrap it in \`\`\` fences`,
    );
  });

  it("rejects a word that is not a tone, telling the tones", () => {
    const r = register("`ok` だが :tone[壊れる]{bad} です");
    expect(r).toMatchObject({ ok: false, field: "cards[0].parts[0].body" });
    expect(message(r)).toBe(
      "cards[0].parts[0].body has :tone[壊れる]{bad}: bad is not a tone; write :tone[text]{tone} with one tone of problem, key, ok, unknown; to show it as plain text, escape the colon as \\:; to show it as code, wrap it in ``` fences",
    );
  });

  it("rejects every notation-like form the screen does not accept", () => {
    for (const [name, body] of rejected) {
      expect(register(body), name).toMatchObject({
        ok: false,
        field: "cards[0].parts[0].body",
      });
    }
    const legacy = parseUserRequestRegistration({
      title: "t",
      cards: [{ key: "x", part: "text", body: ":icon{name=rocket}" }],
    });
    expect(legacy).toMatchObject({ ok: false, field: "cards[0].body" });
  });

  it("finds a bad notation in brackets or after an escaped colon", () => {
    expect(register(":foo[a :icon{name=rocket} b]").ok).toBe(false);
    expect(register("\\::icon{name=rocket}").ok).toBe(false);
  });

  it("checks on_ok and on_ng, which the screen also renders as Markdown, in the same way", () => {
    const withOk = (onOk: string, onNg = "b") =>
      parseRegisterRequest({
        ...base,
        cards: [{ key: "k", parts: [{ part: "text", body: "b" }] }],
        ok_forecast: "mid",
        need_forecast: "low",
        on_ok: onOk,
        on_ng: onNg,
      });
    expect(withOk(":tone[進める]{ok} :icon{name=clock}").ok).toBe(true);
    expect(withOk(":tone[進める]{done}")).toMatchObject({
      ok: false,
      field: "on_ok",
    });
    expect(withOk("a", ":icon{name=rocket}")).toMatchObject({
      ok: false,
      field: "on_ng",
    });
  });
});

describe("画像", () => {
  it("本文の画像の記法は、img を描かず、前後の文はそのまま描く", () => {
    const html = screen("前\n\n![図](https://img.example.test/a.png)\n\n後");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("img.example.test");
    expect(html).toContain("前");
    expect(html).toContain("後");
  });
});

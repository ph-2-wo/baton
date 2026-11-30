import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "../apps/ui/client/src/Markdown";
import { groupTerms, planTerms } from "../apps/ui/client/src/termPlan";

const html = (source: string, marks?: readonly string[]) =>
  renderToStaticMarkup(createElement(Markdown, { source, marks }));

const marked = (h: string) =>
  [...h.matchAll(/<span class="gl"[^>]*>(.*?)<\/span>/gu)].map((m) =>
    m[1]?.replaceAll(/<[^<>]+>/gu, ""),
  );

const scan = (source: string, glossary: string[]) =>
  marked(html(source, planTerms([source], glossary)[0]));

describe("first occurrence", () => {
  it("marks a term only where it first appears in the card", () => {
    expect(scan("tone と tone と tone", ["tone"])).toEqual(["tone"]);
    const h = html("tone と tone", ["tone"]);
    expect(h).toContain("</span> と tone</p>");
  });

  it("marks each term once, in the order they appear", () => {
    expect(scan("key と tone と key と tone", ["tone", "key"])).toEqual([
      "key",
      "tone",
    ]);
  });

  it("marks a term once across the Markdowns of one card, at the first one that has it", () => {
    expect(
      planTerms(["a tone", "tone と key", "key"], ["tone", "key"]),
    ).toEqual([["tone"], ["key"], []]);
  });

  it("gives a Markdown that comes later the term an earlier one could not mark", () => {
    expect(
      planTerms(["[tone](https://example.com)", "tone"], ["tone"]),
    ).toEqual([[], ["tone"]]);
  });

  it("leaves a place that is not a Markdown (null) with nothing, and plans the other cards separately", () => {
    expect(planTerms([null, "tone", null], ["tone"])).toEqual([
      [],
      ["tone"],
      [],
    ]);
    expect(planTerms(["tone"], ["tone"])).toEqual(
      planTerms(["tone"], ["tone"]),
    );
    expect(planTerms([], ["tone"])).toEqual([]);
    expect(planTerms(["tone"], [])).toEqual([[]]);
  });
});

describe("where a term matches", () => {
  it("matches an English term only at word boundaries", () => {
    expect(scan("stone", ["tone"])).toEqual([]);
    expect(scan("tones", ["tone"])).toEqual([]);
    expect(scan("tone_x", ["tone"])).toEqual([]);
    expect(scan("v2tone", ["tone"])).toEqual([]);
    expect(scan("stone と tone", ["tone"])).toEqual(["tone"]);
    expect(scan("tone-mark", ["tone"])).toEqual(["tone"]);
    expect(scan("(tone)", ["tone"])).toEqual(["tone"]);
    expect(scan("tone", ["tone"])).toEqual(["tone"]);
  });

  it("matches a Japanese term as a part of a word", () => {
    expect(scan("用語集を使う", ["用語"])).toEqual(["用語"]);
    expect(scan("この用語集", ["用語集"])).toEqual(["用語集"]);
  });

  it("checks the boundary only on the sides where the term has a letter or digit", () => {
    expect(scan("C++ を使う", ["C++"])).toEqual(["C++"]);
    expect(scan("ABC++ を使う", ["C++"])).toEqual([]);
    expect(scan("APIを呼ぶ", ["API"])).toEqual(["API"]);
    expect(scan("日本語APIを呼ぶ", ["API"])).toEqual(["API"]);
  });

  it("prefers the longer term where two terms start at the same place", () => {
    expect(scan("API キーを渡す", ["API", "API キー"])).toEqual(["API キー"]);
    expect(scan("API キーと API", ["API", "API キー"])).toEqual([
      "API キー",
      "API",
    ]);
  });

  it("matches case-sensitively", () => {
    expect(scan("api と API", ["API"])).toEqual(["API"]);
    expect(html("api", planTerms(["api"], ["API"])[0])).not.toContain(
      'class="gl"',
    );
  });

  it("marks in lists, tables, headings, bold and quotes", () => {
    expect(scan("- tone\n- key", ["tone", "key"])).toEqual(["tone", "key"]);
    expect(
      scan("| 項目 | 値 |\n| :-- | :-- |\n| tone | key |", ["tone", "key"]),
    ).toEqual(["tone", "key"]);
    expect(scan("## tone の話", ["tone"])).toEqual(["tone"]);
    expect(scan("**tone** です", ["tone"])).toEqual(["tone"]);
    expect(scan("> tone を引く", ["tone"])).toEqual(["tone"]);
  });

  it("keeps the rest of the text as it was around the mark", () => {
    expect(html("前の tone 後ろ", ["tone"])).toBe(
      '<div class="md"><p>前の <span class="gl" role="button" tabindex="0" aria-haspopup="dialog" data-term="tone">tone</span> 後ろ</p></div>',
    );
  });
});

describe("inline code", () => {
  it("marks the whole code when the code is exactly the term", () => {
    const h = html("`tone` を使う", planTerms(["`tone` を使う"], ["tone"])[0]);
    expect(h).toContain('data-term="tone"><code>tone</code></span>');
    expect(marked(h)).toEqual(["tone"]);
  });

  it("does not mark a code that only contains the term", () => {
    expect(scan("`tone()` と `my_tone` と `a tone`", ["tone"])).toEqual([]);
  });

  it("counts a marked code as the first occurrence", () => {
    expect(scan("`tone` と tone", ["tone"])).toEqual(["tone"]);
    expect(html("`tone` と tone", ["tone"])).toContain("</span> と tone</p>");
  });

  it("marks a term in the text after a code that only contains it", () => {
    expect(scan("`tone()` を呼ぶ tone", ["tone"])).toEqual(["tone"]);
  });
});

describe("where a term is left alone", () => {
  it("leaves code blocks alone", () => {
    expect(scan("```\ntone\n```", ["tone"])).toEqual([]);
    expect(scan("```ts\nconst tone = 1\n```\n\ntone", ["tone"])).toEqual([
      "tone",
    ]);
  });

  it("leaves the text of links and bare URLs alone", () => {
    expect(scan("[tone](https://example.com)", ["tone"])).toEqual([]);
    expect(scan("https://tone.example.com/tone を見る", ["tone"])).toEqual([]);
    expect(scan("[tone](https://example.com) と tone", ["tone"])).toEqual([
      "tone",
    ]);
  });

  it("leaves :tone and :icon alone, and still reads the text around them", () => {
    expect(scan(":tone[tone を確認]{problem}", ["tone"])).toEqual([]);
    expect(scan(":icon{name=clock} tone", ["tone"])).toEqual(["tone"]);
    expect(scan(":tone[確認]{key} と tone", ["tone"])).toEqual(["tone"]);
  });

  it("marks text that looks like a notation but is not one, as plain text", () => {
    expect(scan(":tone[tone]{bogus}", ["tone"])).toEqual(["tone"]);
  });

  it("leaves a Markdown without marks alone, as in the sheet", () => {
    expect(html("tone と `tone`")).not.toContain('class="gl"');
    expect(html("tone と `tone`", [])).not.toContain('class="gl"');
  });
});

describe("groupTerms", () => {
  const term = (
    id: number,
    word: string,
    sessionId: string,
    workspace: string,
  ) => ({ id, term: word, body: `b${id}`, session_id: sessionId, workspace });
  const idsOf = (m: ReturnType<typeof groupTerms>, word: string) =>
    m.get(word)?.map((t) => t.id);

  it("keeps every explanation of a word, ordered by this session, then the same workspace, then the others, and by registration within each", () => {
    const terms = [
      term(1, "tone", "other-1", "o/else"),
      term(2, "tone", "mate-1", "o/here"),
      term(3, "tone", "me", "o/here"),
      term(4, "tone", "other-2", "o/else"),
      term(5, "tone", "mate-2", "o/here"),
      term(6, "tone", "me", "o/here"),
      term(7, "key", "other-1", "o/else"),
    ];
    const grouped = groupTerms(terms, "me", "o/here");
    expect(idsOf(grouped, "tone")).toEqual([3, 6, 2, 5, 1, 4]);
    expect(idsOf(grouped, "key")).toEqual([7]);
  });

  it("returns nothing for a word with no explanation", () => {
    expect(groupTerms([], "me", "o/here").size).toBe(0);
  });
});

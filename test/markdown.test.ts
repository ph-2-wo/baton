import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { planTerms } from "../apps/ui/client/src/glossary";
import { Markdown } from "../apps/ui/client/src/Markdown";

const md = (source: string, before?: string, marks?: readonly string[]) =>
  renderToStaticMarkup(createElement(Markdown, { source, before, marks }));

describe("emphasis next to Japanese punctuation", () => {
  it("closes ** after 。 and before a following character as bold", () => {
    expect(md("**結論。**次へ進む")).toBe(
      '<div class="md"><p><strong>結論。</strong>次へ進む</p></div>',
    );
  });

  it("closes * around brackets as italic", () => {
    expect(md("*「引用」*です")).toBe(
      '<div class="md"><p><em>「引用」</em>です</p></div>',
    );
  });

  it("closes ~~ after 。 as strikethrough", () => {
    expect(md("~~取り消し。~~次")).toBe(
      '<div class="md"><p><del>取り消し。</del>次</p></div>',
    );
  });

  it("keeps bold that was already closed by spaces as it was", () => {
    expect(md("通常 **太字** です")).toBe(
      '<div class="md"><p>通常 <strong>太字</strong> です</p></div>',
    );
  });
});

describe("a single tilde", () => {
  it("shows ~ as it is, without striking through the text between", () => {
    expect(md("10~20 件と ~3日~ の間")).toBe(
      '<div class="md"><p>10~20 件と ~3日~ の間</p></div>',
    );
  });

  it("still strikes through text between ~~", () => {
    expect(md("~~二つ~~ と ~一つ~")).toBe(
      '<div class="md"><p><del>二つ</del> と ~一つ~</p></div>',
    );
  });
});

describe("the previous version read in the same way", () => {
  const bar = /\bxb\b/u;

  it("puts no change mark on the same body with bold after punctuation and a single tilde", () => {
    const body = "**結論。**次へ進む\n\n10~20 件と ~3日~ の間";
    expect(md(body, body)).not.toMatch(bar);
  });

  it("puts no change mark when only the bold marks were added", () => {
    expect(md("**結論。**次へ進む", "結論。次へ進む")).not.toMatch(bar);
  });
});

describe("glossary terms in bold after punctuation", () => {
  it("marks a term inside bold that closes after 。", () => {
    const source = "**結論。**次へ進む";
    const marks = planTerms([source], ["結論"])[0];
    expect(marks).toEqual(["結論"]);
    expect(md(source, undefined, marks)).toMatch(
      /<strong><span class="gl"[^>]*>結論<\/span>。<\/strong>/u,
    );
  });
});

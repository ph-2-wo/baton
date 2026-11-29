import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Part } from "../shared/model/card";
import { TEXT_DIFF_LIMITS } from "../shared/text-diff";
import { decodeOld, markChanges } from "../apps/ui/client/src/changes";
import { parseBody, type MdNode } from "../apps/ui/client/src/glossary";
import { compareParts } from "../apps/ui/client/src/partChanges";
import { Markdown } from "../apps/ui/client/src/Markdown";

const md = (source: string, before?: string, marks?: readonly string[]) =>
  renderToStaticMarkup(createElement(Markdown, { source, before, marks }));
const plain = (source: string) => md(source);
// class 属性の中の xb を語の境界で探すのは、class の並びが変わっても、ほかの class が増えても当たるようにするため。
const bar = (tag: string) =>
  new RegExp(String.raw`<${tag} class="[^"]*\bxb\b[^"]*"`);

function changedHosts(
  source: string,
  before: string,
): { type: string; old: string[] }[] {
  const tree = parseBody(source);
  markChanges(tree, parseBody(before));
  const out: { type: string; old: string[] }[] = [];
  const walk = (n: MdNode) => {
    const props = n.data?.hProperties;
    if (props?.dataChange !== undefined) {
      out.push({
        type: n.type,
        old: decodeOld(props.dataOld).map((s) =>
          s.parts.map((p) => (p.struck ? `~${p.text}~` : p.text)).join(""),
        ),
      });
    }
    for (const c of n.children ?? []) {
      walk(c);
    }
  };
  walk(tree);
  return out;
}

describe("Markdown with before", () => {
  it("puts a vertical bar on the changed paragraph and keeps the previous sentence with the removed word struck, with no underline and no struck word in the text", () => {
    const html = md("会議を行った予定です", "会議を行う予定です");
    expect(html).toMatch(bar("p"));
    expect(html).not.toMatch(/<(s|u|mark|ins|del)\b/u);
    expect(changedHosts("会議を行った予定です", "会議を行う予定です")).toEqual([
      { type: "paragraph", old: ["会議を~行う~予定です"] },
    ]);
  });

  it("gives the bar of a paragraph that can be pressed a button for the keyboard, labelled for reading out", () => {
    expect(md("会議を行った予定です", "会議を行う予定です")).toMatch(
      /<button[^>]*aria-label="前の文"[^>]*aria-expanded="false"/u,
    );
  });

  it("leaves the paragraph that did not change as it is, next to a changed one", () => {
    const html = md(
      "変わらない段落。\n\n会議を行った予定です",
      "変わらない段落。\n\n会議を行う予定です",
    );
    expect(html).toContain("<p>変わらない段落。</p>");
    expect(html.match(/\bxb\b/gu)).toHaveLength(1);
  });

  it("looks the same as without before when the text did not change", () => {
    const src =
      "# 見出し\n\n変わらない **本文** です。\n\n- 項目 1\n- 項目 2\n\n| a | b |\n|---|---|\n| 1 | 2 |";
    expect(md(src, src)).toBe(plain(src));
  });

  it("does not mark a change that is only in the Markdown notation, and compares the rendered words", () => {
    expect(md("これは **重要** です", "これは 重要 です")).toBe(
      plain("これは **重要** です"),
    );
    expect(md("## 見出し", "# 見出し")).toBe(plain("## 見出し"));
    expect(
      md(
        "[リンク](https://example.com/b) です",
        "[リンク](https://example.com/a) です",
      ),
    ).toBe(plain("[リンク](https://example.com/b) です"));
  });

  it("keeps the bold of a changed word inside bold text, and puts a bar on the paragraph with the previous sentence", () => {
    const html = md("This is **big** news", "This is **small** news");
    expect(html).toContain("<strong>big</strong>");
    expect(html).toMatch(bar("p"));
    expect(
      changedHosts("This is **big** news", "This is **small** news"),
    ).toEqual([{ type: "paragraph", old: ["This is ~small~ news"] }]);
  });

  it("puts a bar, which cannot be pressed, on a whole added paragraph", () => {
    const html = md("一段落目。\n\n二段落目を足した。", "一段落目。");
    expect(html).toContain("<p>一段落目。</p>");
    expect(html).toMatch(bar("p"));
    expect(html).not.toContain("<button");
  });

  it("puts the bar on the paragraph before a removed paragraph, keeps the removed one in its box, and keeps the number of paragraphs", () => {
    const html = md(
      "一段落目。\n\n三段落目。",
      "一段落目。\n\n二段落目は消す。\n\n三段落目。",
    );
    expect(html).toContain("<p>三段落目。</p>");
    expect(html.match(/<p/gu)).toHaveLength(2);
    expect(html.match(/\bxb\b/gu)).toHaveLength(1);
    expect(html).toMatch(/<p class="[^"]*\bxb\b[^"]*"[^>]*>.*一段落目。/su);
    expect(
      changedHosts(
        "一段落目。\n\n三段落目。",
        "一段落目。\n\n二段落目は消す。\n\n三段落目。",
      ),
    ).toEqual([{ type: "paragraph", old: ["~二段落目は消す。~"] }]);
  });

  it("puts one bar on the list that has a changed item, and none on the items", () => {
    const html = md("- 項目A\n- 項目B新", "- 項目A\n- 項目B");
    expect(html).toMatch(bar("ul"));
    expect(html).toContain("<li>項目A</li>");
    expect(html).toMatch(/<li>.*項目B新<\/li>/su);
    expect(html.match(/\bxb\b/gu)).toHaveLength(1);
  });

  it("puts the bar on an ordered list too, and on the inner list only for a change in the inner list", () => {
    expect(md("1. 一つ目\n2. 二つ目新", "1. 一つ目\n2. 二つ目")).toMatch(
      bar("ol"),
    );
    const html = md("- 外A\n  - 内A新\n- 外B", "- 外A\n  - 内A\n- 外B");
    expect(html.match(/\bxb\b/gu)).toHaveLength(1);
    expect(html).toMatch(/<li>外A\n<ul class="[^"]*\bxb\b/u);
  });

  it("keeps the previous sentences of a changed paragraph, with the removed words struck, and does not keep the sentences that did not change", () => {
    const hosts = changedHosts(
      "請求書は、毎月10日までに送ります。\n内容に誤りがあれば、担当者に電話してください。\n返信は、翌営業日までにお願いします。",
      "請求書は、毎月5日までに送ります。\n内容に誤りがあれば、担当者に連絡してください。\n返信は、翌営業日までにお願いします。",
    );
    expect(hosts).toEqual([
      {
        type: "paragraph",
        old: [
          "請求書は、毎月~5~日までに送ります。",
          "内容に誤りがあれば、担当者に~連絡~してください。",
        ],
      },
    ]);
  });

  it("keeps a removed paragraph whole and struck, in the box of the paragraph next to the place it was", () => {
    expect(
      changedHosts(
        "一段落目。\n\n三段落目。",
        "一段落目。\n\n二段落目は消す。\n\n三段落目。",
      ),
    ).toEqual([{ type: "paragraph", old: ["~二段落目は消す。~"] }]);
  });

  it("puts the previous sentences of the items on the list", () => {
    expect(
      changedHosts("- 項目A\n- 項目Bを直した。", "- 項目A\n- 項目Bです。"),
    ).toEqual([{ type: "list", old: ["項目B~です~。"] }]);
  });

  it("compares inline code as a whole: a changed code makes the paragraph changed, and keeps the previous code", () => {
    expect(
      changedHosts(
        "`new.ts` を直すと、全部の画面が動きます。",
        "`old.ts` を直すと、全部の画面が動きます。",
      ),
    ).toEqual([
      { type: "paragraph", old: ["~old.ts~ を直すと、全部の画面が動きます。"] },
    ]);
  });

  it("does not mark an inline code that did not change", () => {
    expect(md("use `a-b-c` here", "use `a-b-c` here")).toBe(
      plain("use `a-b-c` here"),
    );
  });

  it("puts no mark when the sentences are too many to compare", () => {
    const n = Math.floor(Math.sqrt(TEXT_DIFF_LIMITS.maxCells)) + 1;
    const text = (prefix: string) =>
      Array.from({ length: n }, (_, i) => `${prefix}${i}です。`).join("");
    const tree = parseBody(text("後"));
    const untouched = JSON.stringify(tree);
    markChanges(tree, parseBody(text("前")));
    expect(JSON.stringify(tree)).toBe(untouched);
  });

  it("does not compare code blocks", () => {
    const html = md("説明。\n\n```\nnew\n```", "説明。\n\n```\nold\n```");
    expect(html).not.toMatch(/\bxb\b/u);
  });

  it("marks words next to a glossary mark and a tone mark, and keeps both marks", () => {
    const html = md(
      "履歴の中身は、:tone[丸ごと]{key}見られます。",
      "履歴の中身は、:tone[一部を]{key}見られます。",
      ["履歴"],
    );
    expect(html).toMatch(/<span class="gl"[^>]*data-term="履歴">履歴<\/span>/u);
    expect(html).toContain('data-tone="key"');
    expect(html).toMatch(bar("p"));
  });

  it("reads out the same text as without before, and uses no mark, ins or del element", () => {
    const html = md("会議を行った予定です", "会議を行う予定です");
    expect(html).not.toMatch(/<(mark|ins|del)\b/u);
    expect(html.replaceAll(/<[^<>]+>/gu, "")).toBe("会議を行った予定です");
    expect(html).not.toContain("<s>");
  });

  it("puts a bar on a changed heading", () => {
    const html = md("## 見出しを直した", "## 見出しです");
    expect(html).toMatch(bar("h2"));
  });

  it("puts a bar on a changed table cell and no mark on the cell that did not change", () => {
    const html = md(
      "| a | b |\n|---|---|\n| 一 | 二を直す |",
      "| a | b |\n|---|---|\n| 一 | 二 |",
    );
    expect(html).toContain("<td>一</td>");
    expect(html).toMatch(bar("td"));
  });

  it("keeps only the sentence that was changed in a long text as the previous sentence", () => {
    const sentences = Array.from(
      { length: 30 },
      (_, i) => `これは${i}番目の長めの文です。`,
    );
    const changed = sentences.map((s, i) =>
      i === 17 ? "これは17番目の長めの文を直しました。" : s,
    );
    expect(changedHosts(changed.join("\n"), sentences.join("\n"))).toEqual([
      { type: "paragraph", old: ["これは17番目の長めの文~です~。"] },
    ]);
  });

  it("keeps a line break inside an added paragraph as a line break", () => {
    const html = md("前。\n\n足した一行。\n足した二行。", "前。");
    expect(html).toContain("<br/>");
    expect(html).toMatch(bar("p"));
  });
});

const text = (body: string): Part => ({ part: "text", body });
const diff = (file: string, d = "-a\n+b"): Part => ({
  part: "diff",
  file,
  diff: d,
});
const mermaid = (body: string): Part => ({ part: "mermaid", body });

describe("compareParts", () => {
  it("marks equal parts as same, a changed text as text with the old body, and a changed diff as changed", () => {
    const items = compareParts(
      [text("新"), diff("a.ts", "-1\n+3")],
      [text("旧"), diff("a.ts", "-1\n+2")],
    );
    expect(items).toEqual([
      { kind: "part", index: 0, change: { kind: "text", before: "旧" } },
      {
        kind: "part",
        index: 1,
        change: { kind: "changed", before: diff("a.ts", "-1\n+2") },
      },
    ]);
    expect(
      compareParts([text("同"), diff("a.ts")], [text("同"), diff("a.ts")]).map(
        (i) => (i.kind === "part" ? i.change.kind : "gone"),
      ),
    ).toEqual(["same", "same"]);
  });

  it("pairs parts of the same kind in order, so a text added in the middle makes the later text a pair of the later one", () => {
    const items = compareParts([text("A"), text("B")], [text("A")]);
    expect(items).toEqual([
      { kind: "part", index: 0, change: { kind: "same" } },
      { kind: "part", index: 1, change: { kind: "added" } },
    ]);
  });

  it("marks a part with no pair as added, and puts a removed part where it was among the parts that stay", () => {
    const items = compareParts(
      [text("A"), diff("a.ts"), mermaid("graph TD")],
      [text("A"), mermaid("graph LR"), diff("a.ts")],
    );
    expect(
      items.map((i) =>
        i.kind === "part"
          ? `${i.index}:${i.change.kind}`
          : `gone:${i.part.part}`,
      ),
    ).toEqual(["0:same", "1:same", "2:changed"]);

    const removed = compareParts(
      [text("A"), text("C")],
      [text("A"), mermaid("graph TD"), text("C")],
    );
    expect(
      removed.map((i) =>
        i.kind === "part"
          ? `${i.index}:${i.change.kind}`
          : `gone:${i.part.part}`,
      ),
    ).toEqual(["0:same", "gone:mermaid", "1:same"]);
  });

  it("puts removed parts at the start and at the end when they were there", () => {
    const items = compareParts(
      [text("A")],
      [diff("a.ts"), text("A"), diff("b.ts")],
    );
    expect(
      items.map((i) =>
        i.kind === "part"
          ? `${i.index}:${i.change.kind}`
          : `gone:${i.part.part}`,
      ),
    ).toEqual(["gone:diff", "0:same", "gone:diff"]);
  });

  it("treats a part of another kind as added and the old one as removed, put at the end when no part stays", () => {
    const items = compareParts([diff("a.ts")], [text("A")]);
    expect(
      items.map((i) =>
        i.kind === "part"
          ? `${i.index}:${i.change.kind}`
          : `gone:${i.part.part}`,
      ),
    ).toEqual(["0:added", "gone:text"]);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { assert, describe, expect, it } from "vitest";
import { tokenizeByRuns } from "../shared/diff";
import {
  INLINE_DIFF_LIMITS,
  inlineDiffRows,
  pairDiff,
  type DiffRow,
} from "../shared/inline-diff";
import { DiffView } from "../apps/ui/client/src/Diff";

const changedOf = (rows: DiffRow[]) =>
  rows.map((r) =>
    r.segments ? r.segments.filter((s) => s.changed).map((s) => s.text) : null,
  );
const rebuilt = (r: DiffRow) =>
  r.line.charAt(0) + (r.segments ?? []).map((s) => s.text).join("");

describe("inlineDiffRows", () => {
  it("marks only the changed word of a - line and its + line", () => {
    const rows = inlineDiffRows([
      "-次の行へ送る操作は、下の棒の右に置く。",
      "+次の行へ送る操作は、下の棒の左に置く。",
    ]);
    expect(changedOf(rows)).toEqual([["右"], ["左"]]);
  });

  it("keeps the line text and its first character as they are, so the segments join back to the line", () => {
    const lines = [
      " ## 見出し",
      "-const rows = diffLines(p.diff).map((l) => l.trim());",
      "+const rows = diffLines(p.diff).filter(Boolean).map((l) => l.trimEnd());",
      " return rows;",
    ];
    const paired = inlineDiffRows(lines).filter((r) => r.segments);
    expect(paired.map((r) => r.kind)).toEqual(["del", "add"]);
    for (const r of paired) {
      expect(rebuilt(r)).toBe(r.line);
    }
  });

  it("splits by word by default, so a changed verb ending marks the whole word", () => {
    const lines = ["-会議を行う予定です", "+会議を行った予定です"];
    expect(changedOf(inlineDiffRows(lines))).toEqual([["行う"], ["行った"]]);
    expect(changedOf(inlineDiffRows(lines, tokenizeByRuns))).toEqual([
      ["う"],
      ["った"],
    ]);
  });

  it("does not count indentation toward similarity, so different lines with the same indent are not paired", () => {
    expect(
      changedOf(inlineDiffRows(["-        alpha();", "+        zzzzzz = 1;"])),
    ).toEqual([null, null]);
  });

  it("gives context lines and a lone - or + block no segments", () => {
    const rows = inlineDiffRows([
      " 前",
      "-消すだけの行",
      " 間",
      "+足すだけの行",
      " 後",
    ]);
    expect(rows.map((r) => r.kind)).toEqual([
      "context",
      "del",
      "context",
      "add",
      "context",
    ]);
    expect(changedOf(rows)).toEqual([null, null, null, null, null]);
  });

  it("gives a - block at the end of the diff no segments", () => {
    const rows = inlineDiffRows([" 前", "-消すだけの行", "-もう 1 行消す"]);
    expect(rows.map((r) => r.kind)).toEqual(["context", "del", "del"]);
    expect(changedOf(rows)).toEqual([null, null, null]);
    expect(changedOf(inlineDiffRows(["-消すだけの行"]))).toEqual([null]);
  });

  it("leaves a - line that has no similar + line unpaired, and pairs the - line after it with the + line", () => {
    const rows = inlineDiffRows(
      ["-キャッシュを消す", "-値は 100 です。", "+値は 200 です。"],
      tokenizeByRuns,
    );
    expect(changedOf(rows)).toEqual([null, ["100"], ["200"]]);
  });

  it("pairs similar lines in order when the - block and the + block differ in length, and leaves the new line unpaired", () => {
    const rows = inlineDiffRows([
      "-部品の種類は text と diff の 2 つ。",
      "-diff は file と diff を持つ。",
      "+部品の種類は text・diff・image の 3 つ。",
      "+image は画像の並びを持つ。",
      "+diff は file と diff を持つ。",
    ]);
    expect(rows.map((r) => r.segments !== undefined)).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
    expect(changedOf(rows)[1]).toEqual([]);
    expect(changedOf(rows)[4]).toEqual([]);
  });

  it("does not pair lines that are less similar than the minimum, and pairs lines exactly at it", () => {
    const low = inlineDiffRows([
      "-カードを開くと、前の版との違いが上に出る。",
      "+履歴の一覧から選んだ版だけを、横に並べて比べられる。",
    ]);
    expect(changedOf(low)).toEqual([null, null]);
    const chars = (t: string) => Array.from(t);
    expect(changedOf(inlineDiffRows(["-abcde", "+abxyz"], chars))).toEqual([
      ["cde"],
      ["xyz"],
    ]);
    expect(changedOf(inlineDiffRows(["-abcde", "+abxyzw"], chars))).toEqual([
      null,
      null,
    ]);
  });

  it("falls back to the line colour only when a block has more lines than the limit, and computes at the limit", () => {
    const block = (n: number) => [
      ...Array.from({ length: n }, (_, i) => `-行 ${i} の古い文`),
      ...Array.from({ length: n }, (_, i) => `+行 ${i} の新しい文`),
    ];
    const over = inlineDiffRows(block(INLINE_DIFF_LIMITS.maxBlockLines + 1));
    expect(over.every((r) => r.segments === undefined)).toBe(true);
    const atLimit = inlineDiffRows(block(INLINE_DIFF_LIMITS.maxBlockLines));
    expect(atLimit.every((r) => r.segments !== undefined)).toBe(true);
  });

  it("falls back to the line colour only when a pair is too large to compare", () => {
    const words = (n: number, tail: string) =>
      Array.from({ length: n }, (_, i) => `w${i}`).join(" ") + tail;
    // 空白も 1 トークンなので、n 語は約 2n トークンになり、2n × 2n は INLINE_DIFF_LIMITS.maxCells を超える。
    const n = Math.ceil(Math.sqrt(INLINE_DIFF_LIMITS.maxCells));
    expect(pairDiff(words(n, " a"), words(n, " b"))).toBeNull();
    expect(
      changedOf(inlineDiffRows([`-${words(n, " a")}`, `+${words(n, " b")}`])),
    ).toEqual([null, null]);
    expect(
      changedOf(inlineDiffRows([`-${words(5, " a")}`, `+${words(5, " b")}`])),
    ).toEqual([["a"], ["b"]]);
  });

  it("splits Japanese by character type with the fallback tokenizer, and the segments join back to the line", () => {
    const lines = ["-助詞を変える。", "+助詞が変わる。"];
    const byRuns = inlineDiffRows(lines, tokenizeByRuns);
    expect(byRuns.map(rebuilt)).toEqual(lines);
    expect(changedOf(byRuns)).toEqual([["を変える"], ["が変わる"]]);
  });
});

describe("pairDiff", () => {
  it("returns segments that join back to each text and a similarity of 1 for identical texts", () => {
    const r = pairDiff("same text", "same text");
    assert.isNotNull(r);
    expect(r.similarity).toBe(1);
    expect(r.old.map((s) => s.text).join("")).toBe("same text");
    expect(r.old.some((s) => s.changed)).toBe(false);
  });

  const chars = (t: string) => Array.from(t);

  it("keeps a one-character common token as it is at the start or the end of the text, where no change is on both sides", () => {
    expect(pairDiff("ab", "ac", chars)?.old).toEqual([
      { text: "a", changed: false },
      { text: "b", changed: true },
    ]);
    expect(pairDiff("ba", "ca", chars)?.new).toEqual([
      { text: "c", changed: true },
      { text: "a", changed: false },
    ]);
  });

  it("compares a pair whose table is exactly the maximum size, and returns null for a pair one token above it", () => {
    const { maxCells } = INLINE_DIFF_LIMITS;
    expect(pairDiff("a", "a".repeat(maxCells), chars)?.old).toEqual([
      { text: "a", changed: false },
    ]);
    expect(pairDiff("a", "a".repeat(maxCells + 1), chars)).toBeNull();
  });
});

describe("DiffView", () => {
  const render = (diff: string) =>
    renderToStaticMarkup(
      createElement(DiffView, { p: { part: "diff", file: "a.ts", diff } }),
    );
  const diff = " 前\n-const limit = 200;\n+const limit = 500;\n 後\n";

  it("wraps only the changed part of a paired line in a span with class e, inside the line's - or + colour class", () => {
    const html = render(diff);
    expect(html).toContain(
      '<div class="d">-const limit = <span class="e">200</span>;</div>',
    );
    expect(html).toContain(
      '<div class="a">+const limit = <span class="e">500</span>;</div>',
    );
    expect(html).toContain("<div> 前</div>");
  });

  it("reads out the same text as the plain diff, with no mark, ins or del element and no aria attribute on the emphasis", () => {
    const html = render(diff);
    const text = html.replaceAll(/<[^<>]+>/gu, "");
    expect(text).toBe(`a.ts${diff.replaceAll("\n", "")}`);
    expect(html).not.toMatch(/<(mark|ins|del)\b|aria-|role=/u);
  });

  it("shows no emphasis for lines that are not paired", () => {
    expect(render("-消すだけ\n 同じ\n")).not.toContain('class="e"');
  });
});

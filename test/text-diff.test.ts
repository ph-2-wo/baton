import { assert, describe, expect, it } from "vitest";
import { tokenizeByRuns } from "../shared/diff";
import {
  TEXT_DIFF_LIMITS,
  lcsPairs,
  textDiff,
  tokenDiff,
  type TextPart,
} from "../shared/text-diff";

const join = (parts: TextPart[], kinds: string[]) =>
  parts
    .filter((p) => kinds.includes(p.kind))
    .map((p) => p.text)
    .join("");

describe("textDiff", () => {
  it("returns one same part for identical texts", () => {
    expect(textDiff("同じ文です。", "同じ文です。")).toEqual([
      { kind: "same", text: "同じ文です。" },
    ]);
  });

  it("puts the removed words before the added words at the place they changed, and the rest stays same", () => {
    expect(textDiff("会議を行う予定です", "会議を行った予定です")).toEqual([
      { kind: "same", text: "会議を" },
      { kind: "del", text: "行う" },
      { kind: "add", text: "行った" },
      { kind: "same", text: "予定です" },
    ]);
  });

  it("gives back the new text from same and add, and the old text from same and del", () => {
    const a =
      "出し直しのカードは、前の版との違いを別の画面で見せます。\n変わっていない所は開きます。";
    const b =
      "出し直しのカードは、前の版から変わった所に印を付けて見せます。\n変わっていない所は、見たいときだけ開きます。";
    const parts = textDiff(a, b);
    assert.isNotNull(parts);
    expect(join(parts, ["same", "add"])).toBe(b);
    expect(join(parts, ["same", "del"])).toBe(a);
  });

  it("includes a one-character common token between two changes in the change, so the marks are not cut into pieces", () => {
    const parts = textDiff("a-b", "x-y", (t) => Array.from(t));
    expect(parts).toEqual([
      { kind: "del", text: "a-b" },
      { kind: "add", text: "x-y" },
    ]);
  });

  it("keeps a token the caller gave whole, so a changed token is never cut in the middle", () => {
    expect(tokenDiff(["use ", "a-b-c"], ["use ", "a-x-c"])).toEqual([
      { kind: "same", text: "use " },
      { kind: "del", text: "a-b-c" },
      { kind: "add", text: "a-x-c" },
    ]);
  });

  it("returns an empty list for two empty texts, and only add (or only del) when one side is empty", () => {
    expect(textDiff("", "")).toEqual([]);
    expect(textDiff("", "足した")).toEqual([{ kind: "add", text: "足した" }]);
    expect(textDiff("消えた", "")).toEqual([{ kind: "del", text: "消えた" }]);
  });

  it("returns null only when the part between the common head and tail is too large to compare", () => {
    const words = (n: number, prefix: string) =>
      Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
    const n = Math.ceil(Math.sqrt(TEXT_DIFF_LIMITS.maxCells));
    expect(textDiff(words(n, "a"), words(n, "b"))).toBeNull();
    expect(
      textDiff(
        `${words(n, "a")} X ${words(n, "c")}`,
        `${words(n, "a")} Y ${words(n, "c")}`,
        tokenizeByRuns,
      ),
    ).not.toBeNull();
  });
  const chars = (t: string) => Array.from(t);

  it("moves the cut of a removed sentence to the sentence end, when the same ending words come after it", () => {
    expect(
      textDiff("X開きます。\n古い消えます。", "Y開きます。", chars),
    ).toEqual([
      { kind: "del", text: "X" },
      { kind: "add", text: "Y" },
      { kind: "same", text: "開きます。" },
      { kind: "del", text: "\n古い消えます。" },
    ]);
  });

  it("includes a short common part between two larger changes in the change, and keeps a longer one", () => {
    expect(textDiff("AAAA12BBBB", "CCCC12DDDD", chars)).toEqual([
      { kind: "del", text: "AAAA12BBBB" },
      { kind: "add", text: "CCCC12DDDD" },
    ]);
    expect(textDiff("AA1234BB", "CC1234DD", chars)).toEqual([
      { kind: "del", text: "AA" },
      { kind: "add", text: "CC" },
      { kind: "same", text: "1234" },
      { kind: "del", text: "BB" },
      { kind: "add", text: "DD" },
    ]);
  });

  it("keeps a sentence break as the end of a change, even when the common part around it is short", () => {
    expect(textDiff("AAAA。\nBBBB", "CCCC。\nDDDD", chars)).toEqual([
      { kind: "del", text: "AAAA" },
      { kind: "add", text: "CCCC" },
      { kind: "same", text: "。\n" },
      { kind: "del", text: "BBBB" },
      { kind: "add", text: "DDDD" },
    ]);
  });

  it("computes at exactly the maximum size of the part between the common head and tail, and returns null one token above it", () => {
    const n = Math.sqrt(TEXT_DIFF_LIMITS.maxCells);
    expect(n * n).toBe(TEXT_DIFF_LIMITS.maxCells);
    const tokens = (count: number, prefix: string) =>
      Array.from({ length: count }, (_, i) => `${prefix}${i}`);
    expect(tokenDiff(tokens(n, "a"), tokens(n, "b"))).toEqual([
      { kind: "del", text: tokens(n, "a").join("") },
      { kind: "add", text: tokens(n, "b").join("") },
    ]);
    expect(tokenDiff(tokens(n, "a"), tokens(n + 1, "b"))).toBeNull();
  });

  it("moves an added or removed token to the start of the text when the same token follows, because the start of the text is a break", () => {
    expect(textDiff("xxy", "xy", chars)).toEqual([
      { kind: "del", text: "x" },
      { kind: "same", text: "xy" },
    ]);
    expect(textDiff("xy", "xxy", chars)).toEqual([
      { kind: "add", text: "x" },
      { kind: "same", text: "xy" },
    ]);
  });

  it("moves an added or removed token to just after a comma when the same token follows it", () => {
    expect(textDiff("、ab", "、aab", chars)).toEqual([
      { kind: "same", text: "、" },
      { kind: "add", text: "a" },
      { kind: "same", text: "ab" },
    ]);
    expect(textDiff("、aab", "、ab", chars)).toEqual([
      { kind: "same", text: "、" },
      { kind: "del", text: "a" },
      { kind: "same", text: "ab" },
    ]);
  });

  it("does not move a change that both removes and adds, and keeps it where the words changed", () => {
    expect(textDiff("aaa", "aba", chars)).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "a" },
      { kind: "add", text: "b" },
      { kind: "same", text: "a" },
    ]);
  });
});

describe("lcsPairs", () => {
  it("computes at exactly the maximum table size, and returns null one token above it", () => {
    const n = Math.sqrt(TEXT_DIFF_LIMITS.maxCells);
    expect(n * n).toBe(TEXT_DIFF_LIMITS.maxCells);
    const tokens = (count: number, prefix: string) => [
      "same",
      ...Array.from({ length: count - 1 }, (_, i) => `${prefix}${i}`),
    ];
    expect(lcsPairs(tokens(n, "a"), tokens(n, "b"))).toEqual([[0, 0]]);
    expect(lcsPairs(tokens(n, "a"), tokens(n + 1, "b"))).toBeNull();
  });
});

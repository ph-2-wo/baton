import { assert, describe, expect, it } from "vitest";
import { createSegmenter, itemAt } from "../shared/diff";
import { TEXT_DIFF_LIMITS } from "../shared/text-diff";
import {
  compareBlocks,
  isChanged,
  splitSentences,
  type BlockChange,
} from "../apps/ui/client/src/sentences";

const olds = (c: BlockChange) =>
  c.old.map((s) =>
    s.parts.map((p) => (p.struck ? `~${p.text}~` : p.text)).join(""),
  );
const compare = (before: string[], after: string[]) => {
  const blocks = compareBlocks(before, after);
  assert.isNotNull(blocks);
  return blocks;
};

describe("compareBlocks", () => {
  it("marks nothing when the blocks did not change", () => {
    const blocks = ["一つ目の文です。二つ目の文です。", "別の段落です。"];
    expect(compare(blocks, blocks).map(isChanged)).toEqual([false, false]);
  });

  it("returns the previous sentence with the removed word struck, for a sentence that changed a little, and nothing for the sentences that did not change", () => {
    const c = itemAt(
      compare(
        [
          "請求書は、毎月5日までに送ります。\n返信は、翌営業日までにお願いします。",
        ],
        [
          "請求書は、毎月10日までに送ります。\n返信は、翌営業日までにお願いします。",
        ],
      ),
      0,
    );
    expect(olds(c)).toEqual(["請求書は、毎月~5~日までに送ります。"]);
    expect(c.whole).toBe(false);
  });

  it("returns the previous sentence, and that a word was added, when words were only added to a sentence", () => {
    const c = itemAt(
      compare(
        ["請求書は、毎月までに送ります。"],
        ["請求書は、毎月必ず十日までに送ります。"],
      ),
      0,
    );
    expect(olds(c)).toEqual(["請求書は、毎月までに送ります。"]);
    expect(c.added).toBe(true);
    expect(isChanged(c)).toBe(true);
  });

  it("treats sentences that are not alike as a removed sentence and an added one, and the block as wholly added", () => {
    const c = itemAt(
      compare(
        ["古い履歴は30日で消えます。"],
        ["まったく別の話を、ここに足しました。"],
      ),
      0,
    );
    expect(c.whole).toBe(true);
    expect(olds(c)).toEqual(["~古い履歴は30日で消えます。~"]);
  });

  it("marks an added block as whole, with no previous sentence", () => {
    const blocks = compare(
      ["一段落目です。"],
      ["一段落目です。", "足した段落です。"],
    );
    const a = itemAt(blocks, 0);
    const b = itemAt(blocks, 1);
    expect(isChanged(a)).toBe(false);
    expect(b).toEqual({ whole: true, old: [], added: false });
  });

  it("marks a block that got one more sentence as added but not whole", () => {
    const c = itemAt(
      compare(["一つ目の文です。"], ["一つ目の文です。足した文です。"]),
      0,
    );
    expect(c.whole).toBe(false);
    expect(c.added).toBe(true);
    expect(c.old).toEqual([]);
  });

  it("keeps a removed sentence whole and struck, in the block where it was", () => {
    const c = itemAt(
      compare(
        ["一つ目の文です。\n消す文です。\n三つ目の文です。"],
        ["一つ目の文です。\n三つ目の文です。"],
      ),
      0,
    );
    expect(olds(c)).toEqual(["~消す文です。~"]);
  });

  it("puts the previous sentence of a removed paragraph in the paragraph before it", () => {
    const blocks = compare(
      ["一段落目です。", "消す段落です。", "三段落目です。"],
      ["一段落目です。", "三段落目です。"],
    );
    const a = itemAt(blocks, 0);
    const b = itemAt(blocks, 1);
    expect(olds(a)).toEqual(["~消す段落です。~"]);
    expect(isChanged(b)).toBe(false);
  });

  it("keeps a sentence removed at the very start, in the first block", () => {
    const c = itemAt(
      compare(["消す文です。\n残す文です。"], ["残す文です。"]),
      0,
    );
    expect(olds(c)).toEqual(["~消す文です。~"]);
  });

  it("returns the previous sentences in the order of the previous version", () => {
    const c = itemAt(
      compare(
        [
          "請求書は、毎月5日までに送ります。\n担当者には、電話で連絡してください。",
        ],
        [
          "請求書は、毎月10日までに送ります。\n担当者には、メールで連絡してください。",
        ],
      ),
      0,
    );
    expect(olds(c)).toEqual([
      "請求書は、毎月~5~日までに送ります。",
      "担当者には、~電話~で連絡してください。",
    ]);
  });

  it("splits sentences at line breaks and at 。！？, so only the sentence that changed is kept as the previous sentence", () => {
    const c = itemAt(
      compare(
        ["はい！\n今日は晴れです。たぶん"],
        ["はい！\n今日は雨です。たぶん"],
      ),
      0,
    );
    expect(olds(c)).toEqual(["今日は~晴れ~です。"]);
  });

  it("keeps the closing brackets right after 。！？ in the same sentence, so removing the next sentence adds nothing", () => {
    const c = itemAt(compare(["「行きます。」次へ。"], ["「行きます。」"]), 0);
    expect(c).toEqual({
      whole: false,
      old: [{ parts: [{ text: "次へ。", struck: true }] }],
      added: false,
    });
  });

  it("keeps the period of a decimal number inside the sentence, so only the sentence with the changed number is kept", () => {
    const c = itemAt(
      compare(
        ["Hello there. The price is 3.5 dollars today. Bye now."],
        ["Hello there. The price is 4.5 dollars today. Bye now."],
      ),
      0,
    );
    expect(olds(c)).toEqual(["The price is ~3.5~ dollars today."]);
  });

  it("splits a text that mixes Japanese and English at both kinds of sentence end", () => {
    const c = itemAt(
      compare(
        ["アプリを更新します。Please restart the app. 完了です。"],
        ["アプリを更新します。Please close the app. 完了です。"],
      ),
      0,
    );
    expect(olds(c)).toEqual(["Please ~restart~ the app."]);
  });

  it("treats a sentence that moved to another block as removed from the first and added to the second", () => {
    const blocks = compare(
      ["移る文です。", "残る段落です。"],
      ["残る段落です。", "移る文です。"],
    );
    const a = itemAt(blocks, 0);
    const b = itemAt(blocks, 1);
    expect(olds(a)).toEqual(["~移る文です。~"]);
    expect(b.whole).toBe(true);
  });

  it("returns null when the sentences are too many to compare", () => {
    const n = Math.floor(Math.sqrt(TEXT_DIFF_LIMITS.maxCells)) + 1;
    const block = (prefix: string) =>
      Array.from({ length: n }, (_, i) => `${prefix}${i}です。`).join("");
    expect(compareBlocks([block("前")], [block("後")])).toBeNull();
  });
});

describe("splitSentences", () => {
  const segmenter = createSegmenter("sentence");
  assert.isNotNull(segmenter);

  it("splits English sentences at a period, a question mark and an exclamation mark followed by a space", () => {
    expect(splitSentences("Hello there. Really? Yes! Bye.", segmenter)).toEqual(
      ["Hello there.", "Really?", "Yes!", "Bye."],
    );
  });

  it("does not split at a ? or ! that is followed by a letter, as in a URL or optional chaining", () => {
    expect(
      splitSentences("Open https://example.com/a?x=1 now. Bye.", segmenter),
    ).toEqual(["Open https://example.com/a?x=1 now.", "Bye."]);
    expect(splitSentences("Use a?.b here. Done!", segmenter)).toEqual([
      "Use a?.b here.",
      "Done!",
    ]);
  });

  it("splits after an abbreviation such as Mr., as the Unicode sentence boundary does", () => {
    expect(splitSentences("Mr. Smith left. Bye.", segmenter)).toEqual([
      "Mr.",
      "Smith left.",
      "Bye.",
    ]);
  });

  it("splits Japanese at 。！？ and drops the spaces around a sentence, the same with and without Intl.Segmenter", () => {
    const line = "  今日は晴れです。 明日は雨です！ ";
    const expected = ["今日は晴れです。", "明日は雨です！"];
    expect(splitSentences(line, segmenter)).toEqual(expected);
    expect(splitSentences(line, null)).toEqual(expected);
  });

  it("without Intl.Segmenter, splits only at 。！？ and keeps a closing bracket with the sentence", () => {
    expect(splitSentences("「行きます。」次へ。 Hello. Bye.", null)).toEqual([
      "「行きます。」",
      "次へ。",
      "Hello. Bye.",
    ]);
  });
});

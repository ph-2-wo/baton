import { BODY_LANG } from "./body-lang";

// 末尾の改行 1 つを行に数えないのは、git diff の出力をそのまま貼ると最後に改行が付くため。
// shared/model/card-fields.ts の行数の上限の検査と、apps/ui/client の描画が同じ diffLines を使い、数えた行と描いた行をずらさない。
// apps/ui/client のバンドルに zod を入れないよう、zod を読むスキーマのファイルから分けて置く。
export const diffLines = (diff: string): string[] =>
  diff.replace(/\r?\n$/u, "").split(/\r?\n/u);

export type Tokenizer = (text: string) => string[];

// tokenizeByRuns は、Intl.Segmenter を持たない JavaScript のランタイムで、tokenizeByWords が代わりに使う。
// ひらがなの範囲は、始端の U+3040 が未割り当てで字面に出ないので、両端をエスケープで書く。
const RUN = /\w+|[\u{3040}-\u{309F}]+|[゠-ヿ]+|[㐀-䶿一-鿿々]+|\s+|\S/gu;
export const tokenizeByRuns: Tokenizer = (text) => text.match(RUN) ?? [];

/**
 * ロケールを shared/screen-text/index.ts の LANG でなく BODY_LANG にするのは、切るのがカードの本文だから。
 * カードごとの本文の言語は分からないので、BODY_LANG に固定する。
 * 日本語と英語が混ざった本文も BODY_LANG で切れるのは、ICU が、辞書を使う言語の文字に辞書を自動で使うため。
 * 出典は ICU User Guide の Boundary Analysis。
 */
export const createSegmenter = (
  granularity: "word" | "sentence",
): Intl.Segmenter | null =>
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(BODY_LANG, { granularity })
    : null;

let segmenter: Intl.Segmenter | null | undefined;
export const tokenizeByWords: Tokenizer = (text) => {
  segmenter ??= createSegmenter("word");
  return segmenter
    ? Array.from(segmenter.segment(text), (s) => s.segment)
    : tokenizeByRuns(text);
};

// 範囲の外の添字で読むのは計算の誤りなので、undefined を返さずに投げる。
export const outOfRange = (k: number, length: number) =>
  new RangeError(`index ${String(k)} out of range (length ${String(length)})`);

// TypedArray の表は itemAt に通さず、表ごとの読む関数に同じ検査を書く。
// itemAt に通すと、大きい表で約 1.5 倍遅くなる（測った）。
export function itemAt<T>(xs: readonly T[], k: number): T {
  const v = xs[k];
  if (v === undefined) {
    throw outOfRange(k, xs.length);
  }
  return v;
}

// 返す len(i, j) は、a の i 番目以降と b の j 番目以降の最長共通部分列の長さ。
export function lcsTable(a: readonly string[], b: readonly string[]) {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  const len = (i: number, j: number) => {
    const v = t[i * w + j];
    if (v === undefined) {
      throw outOfRange(i * w + j, t.length);
    }
    return v;
  };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] =
        a[i] === b[j]
          ? len(i + 1, j + 1) + 1
          : Math.max(len(i + 1, j), len(i, j + 1));
    }
  }
  return len;
}

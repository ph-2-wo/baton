import {
  itemAt,
  lcsTable,
  outOfRange,
  tokenizeByWords,
  type Tokenizer,
} from "./diff";

/** Segment の text を順につなぐと、元の文に戻る。 */
interface Segment {
  readonly text: string;
  readonly changed: boolean;
}

export interface PairDiff {
  readonly similarity: number;
  readonly old: readonly Segment[];
  readonly new: readonly Segment[];
}

export const INLINE_DIFF_LIMITS = {
  minSimilarity: 0.4,
  maxBlockLines: 20,
  maxCells: 40_000,
} as const;

function lcs(a: string[], b: string[]) {
  const n = a.length;
  const m = b.length;
  const len = lcsTable(a, b);
  const sameA = Array.from({ length: n }, () => false);
  const sameB = Array.from({ length: m }, () => false);
  let chars = 0;
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const token = itemAt(a, i);
    if (token === b[j]) {
      sameA[i] = true;
      sameB[j] = true;
      if (!isSpace(token)) {
        chars += token.length;
      }
      i++;
      j++;
    } else if (len(i + 1, j) >= len(i, j + 1)) {
      i++;
    } else {
      j++;
    }
  }
  return { sameA, sameB, chars };
}

const absorbLoneChars = (tokens: string[], same: boolean[]) =>
  same.map(
    (s, i) =>
      s &&
      !(
        i > 0 &&
        i < tokens.length - 1 &&
        itemAt(tokens, i).length <= 1 &&
        !same[i - 1] &&
        !same[i + 1]
      ),
  );

function toSegments(tokens: string[], same: boolean[]): Segment[] {
  const out: { text: string; changed: boolean }[] = [];
  for (const [i, token] of tokens.entries()) {
    const changed = !same[i];
    const last = out.at(-1);
    if (last?.changed === changed) {
      last.text += token;
    } else {
      out.push({ text: token, changed });
    }
  }
  return out;
}

/** tokenize(oldText) と tokenize(newText) の長さの積が INLINE_DIFF_LIMITS.maxCells を超えるときは null。 */
export function pairDiff(
  oldText: string,
  newText: string,
  tokenize: Tokenizer = tokenizeByWords,
): PairDiff | null {
  return compareTokens(tokenize(oldText), tokenize(newText));
}

// 空白だけのトークンを similarity に数えないのは、字下げが同じだけの別の行を bestPairs が組にしないため。
const isSpace = (token: string) => /^\s+$/u.test(token);
const visibleLength = (tokens: string[]) =>
  tokens.reduce((n, t) => (isSpace(t) ? n : n + t.length), 0);

function compareTokens(a: string[], b: string[]): PairDiff | null {
  if (a.length * b.length > INLINE_DIFF_LIMITS.maxCells) {
    return null;
  }
  const r = lcs(a, b);
  return {
    similarity: (r.chars * 2) / (visibleLength(a) + visibleLength(b) || 1),
    old: toSegments(a, absorbLoneChars(a, r.sameA)),
    new: toSegments(b, absorbLoneChars(b, r.sameB)),
  };
}

type DiffRowKind = "add" | "del" | "context";

export interface DiffRow {
  /** 行頭の記号を含む、元の行。 */
  readonly line: string;
  readonly kind: DiffRowKind;
  /** bestPairs が選んだ行だけが持ち、text をつなぐと line の先頭の 1 字を除いた文字列になる。 */
  readonly segments?: readonly Segment[];
}

const kindOf = (line: string): DiffRowKind => {
  if (line.startsWith("+")) {
    return "add";
  }
  if (line.startsWith("-")) {
    return "del";
  }
  return "context";
};

export function inlineDiffRows(
  lines: readonly string[],
  tokenize: Tokenizer = tokenizeByWords,
): DiffRow[] {
  const rows: RowDraft[] = lines.map((line) => ({ line, kind: kindOf(line) }));
  let i = 0;
  while (i < rows.length) {
    if (itemAt(rows, i).kind !== "del") {
      i++;
      continue;
    }
    const delStart = i;
    while (rows[i]?.kind === "del") {
      i++;
    }
    const addStart = i;
    while (rows[i]?.kind === "add") {
      i++;
    }
    pairBlock(
      rows.slice(delStart, addStart),
      rows.slice(addStart, i),
      tokenize,
    );
  }
  return rows;
}

interface RowDraft {
  line: string;
  kind: DiffRowKind;
  segments?: readonly Segment[];
}

function pairBlock(
  delRows: RowDraft[],
  addRows: RowDraft[],
  tokenize: Tokenizer,
) {
  const { minSimilarity, maxBlockLines } = INLINE_DIFF_LIMITS;
  const m = delRows.length;
  const p = addRows.length;
  if (p === 0 || m > maxBlockLines || p > maxBlockLines) {
    return;
  }
  const addTokens = addRows.map((r) => tokenize(r.line.slice(1)));
  const cands = delRows.flatMap((r) => {
    const a = tokenize(r.line.slice(1));
    return addTokens.map((b) => compareTokens(a, b));
  });
  const cand = (x: number, y: number) => {
    const c = itemAt(cands, x * p + y);
    return c !== null && c.similarity >= minSimilarity ? c : null;
  };
  for (const { x, y, pair } of bestPairs(m, p, cand)) {
    itemAt(delRows, x).segments = pair.old;
    itemAt(addRows, y).segments = pair.new;
  }
}

function bestPairs<T extends { similarity: number }>(
  m: number,
  p: number,
  cand: (x: number, y: number) => T | null,
): { x: number; y: number; pair: T }[] {
  // best(x, y) は、x 以上の x' と y 以上の y' の cand(x', y') を、x' と y' の順を保って選んだときの similarity の合計の最大。
  const w = p + 1;
  const bests = new Float64Array((m + 1) * w);
  const best = (x: number, y: number) => {
    const v = bests[x * w + y];
    if (v === undefined) {
      throw outOfRange(x * w + y, bests.length);
    }
    return v;
  };
  for (let x = m - 1; x >= 0; x--) {
    for (let y = p - 1; y >= 0; y--) {
      const c = cand(x, y);
      bests[x * w + y] = Math.max(
        best(x + 1, y),
        best(x, y + 1),
        c === null ? 0 : best(x + 1, y + 1) + c.similarity,
      );
    }
  }
  const pairs: { x: number; y: number; pair: T }[] = [];
  let x = 0;
  let y = 0;
  while (x < m && y < p) {
    const c = cand(x, y);
    if (c !== null && best(x, y) === best(x + 1, y + 1) + c.similarity) {
      pairs.push({ x: x++, y: y++, pair: c });
    } else if (best(x, y) === best(x + 1, y)) {
      x++;
    } else {
      y++;
    }
  }
  return pairs;
}

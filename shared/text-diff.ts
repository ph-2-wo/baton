// pairDiff は PairDiff の old と new を別々に返し、old にだけある語を new のどこに置くかを返さないので、textDiff を別に持つ。
import { itemAt, lcsTable, tokenizeByWords, type Tokenizer } from "./diff";
import {
  absorbSmallSame,
  alignToBreaks,
  joined,
  type Run,
} from "./text-diff-cleanup";

type TextPartKind = "same" | "add" | "del";

/** textDiff の結果の、same と add の text をつなぐと newText、same と del の text をつなぐと oldText に戻る。 */
export interface TextPart {
  readonly kind: TextPartKind;
  readonly text: string;
}

export const TEXT_DIFF_LIMITS = {
  maxCells: 1_000_000,
} as const;

interface Op {
  kind: TextPartKind;
  token: string;
}

function alignTokens(a: string[], b: string[]): Op[] {
  const len = lcsTable(a, b);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const tokenA = itemAt(a, i);
    const tokenB = itemAt(b, j);
    if (tokenA === tokenB) {
      ops.push({ kind: "same", token: tokenA });
      i++;
      j++;
    } else if (len(i + 1, j) >= len(i, j + 1)) {
      ops.push({ kind: "del", token: tokenA });
      i++;
    } else {
      ops.push({ kind: "add", token: tokenB });
      j++;
    }
  }
  for (const token of a.slice(i)) {
    ops.push({ kind: "del", token });
  }
  for (const token of b.slice(j)) {
    ops.push({ kind: "add", token });
  }
  return ops;
}

/**
 * 前後の同じトークンを除いた後のトークン数の積が TEXT_DIFF_LIMITS.maxCells を超えるときは null。
 * 呼び出し側は、続いた変更の中の TextPart が del を先、add を後に並ぶことを前提にしてよい。
 */
export function textDiff(
  oldText: string,
  newText: string,
  tokenize: Tokenizer = tokenizeByWords,
): TextPart[] | null {
  return tokenDiff(tokenize(oldText), tokenize(newText));
}

const runsOf = (ops: Op[]): Run[] => {
  const runs: Run[] = [];
  for (const op of ops) {
    let last = runs.at(-1);
    if (op.kind === "same") {
      if (last?.same) {
        last.tokens.push(op.token);
      } else {
        runs.push({ same: true, tokens: [op.token] });
      }
    } else {
      if (last === undefined || last.same) {
        last = { same: false, del: [], add: [] };
        runs.push(last);
      }
      (op.kind === "del" ? last.del : last.add).push(op.token);
    }
  }
  return runs;
};

/** 引数 a と b には、textDiff の oldText と newText に当たる文章を、つなぐと元の文章に戻るトークンに分けて渡す。 */
export function tokenDiff(a: string[], b: string[]): TextPart[] | null {
  const { head, tail } = commonEnds(a, b);
  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);
  if (midA.length * midB.length > TEXT_DIFF_LIMITS.maxCells) {
    return null;
  }
  const same = (tokens: string[]): Op[] =>
    tokens.map((token) => ({ kind: "same", token }));
  const ops = [
    ...same(a.slice(0, head)),
    ...alignTokens(midA, midB),
    ...same(a.slice(a.length - tail)),
  ];
  return partsOf(alignToBreaks(absorbSmallSame(runsOf(splitLoneSame(ops)))));
}

// head と tail の区間は重ならない。
function commonEnds(a: string[], b: string[]) {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) {
    head++;
  }
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++;
  }
  return { head, tail };
}

// 前後を same でない Op に挟まれた 1 文字の same の Op を del と add に分けるのは、偶然一致した 1 文字で差分が細切れにならないようにするため。
function splitLoneSame(ops: Op[]): Op[] {
  const loneSame = (op: Op, k: number) =>
    op.kind === "same" &&
    op.token.length <= 1 &&
    k > 0 &&
    k < ops.length - 1 &&
    itemAt(ops, k - 1).kind !== "same" &&
    itemAt(ops, k + 1).kind !== "same";
  return ops.flatMap((op, k) =>
    loneSame(op, k)
      ? [
          { kind: "del" as const, token: op.token },
          { kind: "add" as const, token: op.token },
        ]
      : [op],
  );
}

function partsOf(runs: Run[]): TextPart[] {
  const parts: TextPart[] = [];
  const push = (kind: TextPartKind, text: string) => {
    if (text === "") {
      return;
    }
    const last = parts.at(-1);
    if (last?.kind === kind) {
      parts[parts.length - 1] = { kind, text: last.text + text };
    } else {
      parts.push({ kind, text });
    }
  };
  for (const r of runs) {
    if (r.same) {
      push("same", joined(r.tokens));
    } else {
      push("del", joined(r.del));
      push("add", joined(r.add));
    }
  }
  return parts;
}

/** 返す組は (a の位置, b の位置) で、前から並ぶ。
 * a と b のトークン数の積が TEXT_DIFF_LIMITS.maxCells を超えるときは null。 */
export function lcsPairs(
  a: readonly string[],
  b: readonly string[],
): [number, number][] | null {
  if (a.length * b.length > TEXT_DIFF_LIMITS.maxCells) {
    return null;
  }
  const len = lcsTable(a, b);
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i++, j++]);
    } else if (len(i + 1, j) >= len(i, j + 1)) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

import { itemAt } from "./diff";

export type Run =
  | { same: true; tokens: string[] }
  | { same: false; del: string[]; add: string[] };

export const joined = (tokens: string[]) => tokens.join("");
const changeSize = (r: Run) =>
  r.same ? 0 : Math.max(joined(r.del).length, joined(r.add).length);
// SENTENCE_END を、apps/ui/client/src/sentences.ts と同じ UAX #29 の文の区切りには替えない。
// SENTENCE_END にピリオドを足すと、日本語の本文の中のファイル名や小数の所で、. を含む短い same の Run を absorbSmallSame が取り込まなくなる。
// 英語の文では、SENTENCE_END にピリオドが無いので、元から文の区切りが効かない。
const SENTENCE_END = /[。！？\n]/u;

export function absorbSmallSame(runs: Run[]): Run[] {
  for (let again = true; again;) {
    again = false;
    for (let i = 1; i < runs.length - 1; i++) {
      const mid = itemAt(runs, i);
      const a = itemAt(runs, i - 1);
      const b = itemAt(runs, i + 1);
      if (!mid.same || a.same || b.same) {
        continue;
      }
      const text = joined(mid.tokens);
      if (
        SENTENCE_END.test(text) ||
        text.length > Math.min(changeSize(a), changeSize(b))
      ) {
        continue;
      }
      runs.splice(i - 1, 3, {
        same: false,
        del: [...a.del, ...mid.tokens, ...b.del],
        add: [...a.add, ...mid.tokens, ...b.add],
      });
      again = true;
      break;
    }
  }
  return runs;
}

const breakScore = (l: string | undefined, r: string | undefined): number => {
  if (l === undefined || r === undefined || l === "\n" || r === "\n") {
    return 5;
  }
  if (/[。！？][」』）)]*$/u.test(l)) {
    return 4;
  }
  if (/[、，,]$/u.test(l)) {
    return 2;
  }
  if (/\s$/u.test(l) || /^\s/u.test(r)) {
    return 1;
  }
  return 0;
};

/** del か add の片方だけを持つ Run は、前後の same の Run と同じトークンの分だけずらしても同じ差分を表すので、位置が 1 つに決まらない。 */
export function alignToBreaks(runs: Run[]): Run[] {
  for (let i = 1; i < runs.length - 1; i++) {
    const c = itemAt(runs, i);
    const p = itemAt(runs, i - 1);
    const n = itemAt(runs, i + 1);
    if (
      c.same ||
      !p.same ||
      !n.same ||
      (c.del.length === 0) === (c.add.length === 0)
    ) {
      continue;
    }
    const key = c.del.length > 0 ? "del" : "add";
    const moved = c[key];
    const all = [...p.tokens, ...moved, ...n.tokens];
    const d = moved.length;
    const best = bestShift(all, p.tokens.length, d);
    p.tokens = all.slice(0, best);
    c[key] = all.slice(best, best + d);
    n.tokens = all.slice(best + d);
  }
  return runs;
}

function bestShift(all: string[], start: number, d: number): number {
  // 端の外（all[-1]・all[all.length]）は undefined で読み、breakScore が端として扱う。
  const score = (s: number) =>
    breakScore(all[s - 1], all[s]) + breakScore(all[s + d - 1], all[s + d]);
  let best = start;
  let bestScore = score(best);
  for (let s = start; s + d < all.length && all[s] === all[s + d];) {
    s++;
    if (score(s) > bestScore) {
      [best, bestScore] = [s, score(s)];
    }
  }
  for (let s = start; s > 0 && all[s - 1] === all[s + d - 1];) {
    s--;
    if (score(s) > bestScore) {
      [best, bestScore] = [s, score(s)];
    }
  }
  return best;
}

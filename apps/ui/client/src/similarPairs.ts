import { itemAt } from "../../../../shared/diff";
import { INLINE_DIFF_LIMITS } from "../../../../shared/inline-diff";

type Score = (x: number, y: number) => number;

function bestSums(
  sim: Score,
  usable: (x: number, y: number) => boolean,
  m: number,
  p: number,
): number[][] {
  const bests = Array.from({ length: m + 1 }, () =>
    Array.from({ length: p + 1 }, () => 0),
  );
  const best = (x: number, y: number) => itemAt(itemAt(bests, x), y);
  for (let x = m - 1; x >= 0; x--) {
    for (let y = p - 1; y >= 0; y--) {
      itemAt(bests, x)[y] = Math.max(
        best(x + 1, y),
        best(x, y + 1),
        usable(x, y) ? best(x + 1, y + 1) + sim(x, y) : 0,
      );
    }
  }
  return bests;
}

/**
 * 返す [x, y] は sims の行と列の添字で、x と y の小さい順に並ぶ。
 */
export function similarPairs(
  sims: readonly (readonly number[])[],
  m: number,
  p: number,
): [number, number][] {
  const sim = (x: number, y: number) => itemAt(itemAt(sims, x), y);
  const usable = (x: number, y: number) =>
    sim(x, y) >= INLINE_DIFF_LIMITS.minSimilarity;
  const bests = bestSums(sim, usable, m, p);
  const best = (x: number, y: number) => itemAt(itemAt(bests, x), y);
  const pairs: [number, number][] = [];
  let x = 0;
  let y = 0;
  while (x < m && y < p) {
    if (
      usable(x, y) &&
      Math.abs(best(x, y) - (best(x + 1, y + 1) + sim(x, y))) < 1e-9
    ) {
      pairs.push([x, y]);
      x++;
      y++;
    } else if (Math.abs(best(x, y) - best(x + 1, y)) < 1e-9) {
      x++;
    } else {
      y++;
    }
  }
  return pairs;
}

import { itemAt } from "../../../../shared/diff";
import type { Part } from "../../../../shared/model/card";

export type PartChange =
  | { kind: "same" }
  | { kind: "text"; before: string }
  | { kind: "changed"; before: Part }
  | { kind: "added" };

export type PartItem =
  | { kind: "part"; index: number; change: PartChange }
  | { kind: "gone"; part: Part };

function changeOf(now: Part, before: Part | undefined): PartChange {
  if (before === undefined) {
    return { kind: "added" };
  }
  // Part の property の順は shared/model/card.ts の cardBody で決まるので、JSON.stringify の文字列で比べてよい。
  if (JSON.stringify(now) === JSON.stringify(before)) {
    return { kind: "same" };
  }
  return now.part === "text" && before.part === "text"
    ? { kind: "text", before: before.body }
    : { kind: "changed", before };
}

export function compareParts(
  parts: readonly Part[],
  before: readonly Part[],
): PartItem[] {
  const nth = (list: readonly Part[], i: number) =>
    list.slice(0, i).filter((p) => p.part === itemAt(list, i).part).length;
  const pairOf = (i: number) =>
    before.findIndex(
      (b, j) =>
        b.part === itemAt(parts, i).part && nth(before, j) === nth(parts, i),
    );
  const pairs = parts.map((_, i) => pairOf(i));
  const taken = new Set(pairs.filter((j) => j >= 0));
  const items: PartItem[] = [];
  let next = 0;
  const flushGone = (upTo: number) => {
    for (; next < upTo; next++) {
      if (!taken.has(next)) {
        items.push({ kind: "gone", part: itemAt(before, next) });
      }
    }
  };
  for (const [index, part] of parts.entries()) {
    const j = itemAt(pairs, index);
    if (j >= 0) {
      flushGone(j);
    }
    items.push({
      kind: "part",
      index,
      change: changeOf(part, j >= 0 ? itemAt(before, j) : undefined),
    });
    if (j >= 0) {
      next = Math.max(next, j + 1);
    }
  }
  flushGone(before.length);
  return items;
}

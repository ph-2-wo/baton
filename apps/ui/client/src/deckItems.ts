import type { CardSummary } from "../../../../shared/model/actions";
import type {
  RemovedCardRef,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { itemAt } from "../../../../shared/diff";

export type DeckItem =
  | { kind: "card"; card: CardSummary }
  | { kind: "removed"; removed: RemovedCardRef }
  | { kind: "answer" };

// after が null の removed_cards を、removed でない最初の DeckItem の後ろに寄せるのは、先頭では scrollTo で届かなかったため。
export function deckItems(item: ScreenAction | ScreenRequest): DeckItem[] {
  const removedAfter = (key: string | null): DeckItem[] =>
    item.removed_cards
      .filter((r) => r.after === key)
      .map((removed) => ({ kind: "removed", removed }));
  const items: DeckItem[] = [
    ...removedAfter(null),
    ...item.cards.flatMap((card): DeckItem[] => [
      { kind: "card", card },
      ...removedAfter(card.key),
    ]),
    { kind: "answer" },
  ];
  const first = items.findIndex((i) => i.kind !== "removed");
  return [
    itemAt(items, first),
    ...items.slice(0, first),
    ...items.slice(first + 1),
  ];
}

export type DeckPart = DeckItem | { kind: "strip"; removed: RemovedCardRef[] };

export function deckParts(
  item: ScreenAction | ScreenRequest,
  opened: ReadonlySet<string>,
): DeckPart[] {
  const parts: DeckPart[] = [];
  for (const i of deckItems(item)) {
    const tail = parts.at(-1);
    if (i.kind !== "removed" || opened.has(i.removed.key)) {
      parts.push(i);
    } else if (tail?.kind === "strip") {
      tail.removed.push(i.removed);
    } else {
      parts.push({ kind: "strip", removed: [i.removed] });
    }
  }
  return parts;
}

export const isChangedCard = (
  item: ScreenAction | ScreenRequest,
  card: CardSummary,
): boolean => item.changed_since_seen.includes(card.card_id);

export const comparedAt = (item: ScreenAction | ScreenRequest): number =>
  item.compared_with === null ? -1 : item.chain.indexOf(item.compared_with);

export function compareCardId(
  item: ScreenAction | ScreenRequest,
  card: CardSummary,
  cardIds: readonly (number | null)[] | undefined,
  past: boolean,
): number | null {
  if (past || !isChangedCard(item, card)) {
    return null;
  }
  return cardIds?.[comparedAt(item)] ?? null;
}

export function stopMarks(
  item: ScreenAction | ScreenRequest,
  opened: ReadonlySet<string>,
): boolean[] {
  return deckParts(item, opened).flatMap((p) =>
    p.kind === "strip"
      ? []
      : [p.kind === "card" && isChangedCard(item, p.card)],
  );
}

export const firstChangedStop = (item: ScreenAction | ScreenRequest): number =>
  Math.max(0, stopMarks(item, new Set()).indexOf(true));

export interface VersionRun {
  from: number;
  to: number;
}

export function versionRuns(cardIds: (number | null)[]): VersionRun[] {
  const runs: VersionRun[] = [];
  for (const [i, id] of cardIds.entries()) {
    const run = runs.at(-1);
    if (run !== undefined && cardIds[run.from] === id) {
      run.to = i;
    } else {
      runs.push({ from: i, to: i });
    }
  }
  return runs;
}

export const pickVersion = (run: VersionRun, currentAt: number): number =>
  run.from <= currentAt && currentAt <= run.to ? currentAt : run.from;

// scrollLeftToShow の targets は優先する順に並べる（全部が収まらないときは、先頭のものだけを見せる）。
export interface Span {
  left: number;
  right: number;
}

export function scrollLeftToShow(
  scrollLeft: number,
  viewWidth: number,
  targets: Span[],
): number {
  const [first] = targets;
  if (first === undefined) {
    return scrollLeft;
  }
  const all = {
    left: Math.min(...targets.map((t) => t.left)),
    right: Math.max(...targets.map((t) => t.right)),
  };
  const span = all.right - all.left <= viewWidth ? all : first;
  if (span.left < scrollLeft) {
    return span.left;
  }
  if (span.right > scrollLeft + viewWidth) {
    return span.right - viewWidth;
  }
  return scrollLeft;
}

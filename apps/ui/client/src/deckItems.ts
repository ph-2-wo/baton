import type { CardSummary } from "../../../../shared/model/actions";
import type {
  RemovedCardRef,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { itemAt } from "../../../../shared/diff";

// 括弧を付けるのは、カードの key（KEY_PATTERN）と重ならないため。
export const ANSWER_STOP = "(answer)";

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

const stopParts = (
  item: ScreenAction | ScreenRequest,
  opened: ReadonlySet<string>,
) => deckParts(item, opened).filter((p) => p.kind !== "strip");

export const stopMarks = (
  item: ScreenAction | ScreenRequest,
  opened: ReadonlySet<string>,
  answerChanged: boolean,
): boolean[] =>
  stopParts(item, opened).map((p) => {
    if (p.kind === "answer") {
      return answerChanged;
    }
    return p.kind === "card" && isChangedCard(item, p.card);
  });

export const firstChangedStop = (item: ScreenAction | ScreenRequest): number =>
  Math.max(0, stopMarks(item, new Set(), false).indexOf(true));

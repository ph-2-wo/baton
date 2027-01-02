// apps/ui/client のバンドルからも読むので、zod を読まない。
import { cardName, type CardContent } from "./model/card";
import type { RemovedCardRef, ScreenHistory } from "./model/responses";

interface ChainCard {
  key: string;
  card_id: number;
  content?: CardContent;
}
export interface ChainVersion {
  seq: number;
  cards: ChainCard[];
}

// versions は古い順で、最後の要素を、seq が comparedSeq の要素と比べる。
// removed_cards の label は、外したカードの content があるときだけ付く。
export function versionHistory(
  versions: readonly ChainVersion[],
  comparedSeq: number | null,
): Omit<ScreenHistory, "chain" | "seen_through"> {
  const now = versions.at(-1);
  if (now === undefined) {
    return {
      compared_with: null,
      changed_since_seen: [],
      older_cards: [],
      removed_cards: [],
    };
  }
  const earlier = versions.slice(0, -1);
  const compared = earlier.find((v) => v.seq === comparedSeq);
  return {
    compared_with: compared?.seq ?? null,
    ...comparedCards(now, earlier, compared),
    removed_cards: removedCardsOf(now, earlier),
  };
}

function comparedCards(
  now: ChainVersion,
  earlier: readonly ChainVersion[],
  compared: ChainVersion | undefined,
): Pick<ScreenHistory, "changed_since_seen" | "older_cards"> {
  if (compared === undefined) {
    return { changed_since_seen: [], older_cards: [] };
  }
  const beforeCompared = earlier.slice(0, earlier.indexOf(compared));
  const inCompared = (c: ChainCard) =>
    compared.cards.some((p) => p.card_id === c.card_id);
  const isIn = (v: ChainVersion, c: ChainCard) =>
    v.cards.find((p) => p.key === c.key)?.card_id === c.card_id;
  return {
    changed_since_seen: now.cards
      .filter((c) => !inCompared(c))
      .map((c) => c.card_id),
    older_cards: now.cards
      .filter((c) => inCompared(c) && beforeCompared.some((v) => !isIn(v, c)))
      .map((c) => c.card_id),
  };
}

// earlier は now より前のバージョンで、古い順。
function removedCardsOf(
  now: ChainVersion,
  earlier: readonly ChainVersion[],
): RemovedCardRef[] {
  const nowKeys = new Set(now.cards.map((c) => c.key));
  const listed = new Set<string>();
  const removedCards: RemovedCardRef[] = [];
  let next = now;
  for (const v of earlier.toReversed()) {
    let anchor: string | null = null;
    for (const c of v.cards) {
      if (nowKeys.has(c.key)) {
        anchor = c.key;
      } else if (!listed.has(c.key)) {
        listed.add(c.key);
        const label = c.content && cardName(c.content);
        removedCards.push({
          key: c.key,
          ...(label === undefined ? {} : { label }),
          removed_in: next.seq,
          after: anchor,
        });
      }
    }
    next = v;
  }
  return removedCards;
}

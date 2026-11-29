const CARD_H = 620;
// styles.css の PC の幅の .row の、.next の高さと .deck の上下の padding と同じ値にする。
const NEXT_H = 40;
const DECK_PAD_Y = 16;
const GRID_FACTOR = 1.5;

export type DeckMode = "grid" | "carousel";

export function deckMode(rowHeight: number): DeckMode {
  const usable = rowHeight - NEXT_H - DECK_PAD_Y;
  return usable >= CARD_H * GRID_FACTOR ? "grid" : "carousel";
}

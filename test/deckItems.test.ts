import { describe, expect, it } from "vitest";
import type { ScreenAction } from "../shared/model/responses";
import {
  deckItems,
  deckParts,
  firstChangedStop,
  stopMarks,
  type DeckItem,
  type DeckPart,
} from "../apps/ui/client/src/deckItems";

describe("deckItems", () => {
  const item = (cards: string[], removed: [string, string | null][]) =>
    ({
      cards: cards.map((key) => ({ key })),
      removed_cards: removed.map(([key, after]) => ({ key, after })),
    }) as unknown as ScreenAction;
  const nameOf = (i: DeckItem) => {
    if (i.kind === "card") {
      return i.card.key;
    }
    if (i.kind === "removed") {
      return `~${i.removed.key}`;
    }
    return "answer";
  };
  const names = (action: ScreenAction) => deckItems(action).map(nameOf);

  it("puts a removed card after the card it followed, several in their order, and the answer card at the end", () => {
    expect(
      names(
        item(
          ["a", "b"],
          [
            ["x", "a"],
            ["y", "a"],
            ["z", "b"],
          ],
        ),
      ),
    ).toEqual(["a", "~x", "~y", "b", "~z", "answer"]);
  });

  it("moves removed cards that led the deck to after the first card, so the first stop is a card", () => {
    expect(
      names(
        item(
          ["a", "b"],
          [
            ["x", null],
            ["y", null],
            ["z", "a"],
          ],
        ),
      ),
    ).toEqual(["a", "~x", "~y", "~z", "b", "answer"]);
  });

  it("puts removed cards that led a deck without cards after the answer card", () => {
    expect(names(item([], [["x", null]]))).toEqual(["answer", "~x"]);
    expect(names(item([], []))).toEqual(["answer"]);
  });

  it("gathers removed cards that follow each other into one strip, and an open one is a card that breaks the strip", () => {
    const action = item(
      ["a", "b"],
      [
        ["x", "a"],
        ["y", "a"],
        ["z", "a"],
        ["w", "b"],
      ],
    );
    const partName = (p: DeckPart) => {
      if (p.kind === "strip") {
        return p.removed.map((r) => r.key).join("");
      }
      if (p.kind === "card") {
        return p.card.key;
      }
      if (p.kind === "removed") {
        return `[${p.removed.key}]`;
      }
      return "answer";
    };
    const shape = (openKeys: string[]) =>
      deckParts(action, new Set(openKeys)).map(partName);
    expect(shape([])).toEqual(["a", "xyz", "b", "w", "answer"]);
    expect(shape(["y"])).toEqual(["a", "x", "[y]", "z", "b", "w", "answer"]);
    expect(shape(["x", "z", "w"])).toEqual([
      "a",
      "[x]",
      "y",
      "[z]",
      "b",
      "[w]",
      "answer",
    ]);
  });

  it("gathers every removed card of a deck without cards into one strip after the answer card", () => {
    const parts = deckParts(
      item(
        [],
        [
          ["x", null],
          ["y", null],
          ["z", null],
        ],
      ),
      new Set(),
    );
    expect(parts.map((p) => p.kind)).toEqual(["answer", "strip"]);
    expect(parts[1]).toMatchObject({
      removed: [{ key: "x" }, { key: "y" }, { key: "z" }],
    });
  });
});

describe("stopMarks / firstChangedStop", () => {
  const item = (
    cards: [string, boolean][],
    removed: [string, string | null][],
  ) =>
    ({
      changed_since_seen: cards.flatMap(([, changed], i) =>
        changed ? [i + 1] : [],
      ),
      cards: cards.map(([key], i) => ({ key, card_id: i + 1, changed: true })),
      removed_cards: removed.map(([key, after]) => ({ key, after })),
    }) as unknown as ScreenAction;

  it("has one stop per card, open removed card and the answer card, and none for a closed removed card", () => {
    const x = item(
      [
        ["a", false],
        ["b", false],
      ],
      [
        ["x", null],
        ["y", "a"],
      ],
    );
    expect(stopMarks(x, new Set(), false)).toHaveLength(3);
    expect(stopMarks(x, new Set(["y"]), false)).toHaveLength(4);
    expect(stopMarks(item([], [["x", null]]), new Set(), false)).toHaveLength(
      1,
    );
  });

  it("marks the cards that changed since the last seen version, whatever the card's own changed says, and nothing when none did", () => {
    const cards: [string, boolean][] = [
      ["a", false],
      ["b", true],
      ["c", true],
    ];
    expect(stopMarks(item(cards, [["x", "a"]]), new Set(["x"]), false)).toEqual(
      [false, false, true, true, false],
    );
    expect(
      stopMarks(
        item(
          [
            ["a", false],
            ["b", false],
          ],
          [],
        ),
        new Set(),
        false,
      ),
    ).toEqual([false, false, false]);
  });

  it("marks the answer card only when it is told that the answer changed, and still opens at the first changed card", () => {
    const x = item([["a", false]], []);
    expect(stopMarks(x, new Set(), true)).toEqual([false, true]);
    expect(firstChangedStop(x)).toBe(0);
  });

  it("opens the deck at the first changed card, counting only the stops before it, and at the first stop when nothing changed", () => {
    expect(
      firstChangedStop(
        item(
          [
            ["a", false],
            ["b", false],
            ["c", true],
            ["d", true],
          ],
          [
            ["x", "a"],
            ["y", "b"],
          ],
        ),
      ),
    ).toBe(2);
    expect(
      firstChangedStop(
        item(
          [
            ["a", false],
            ["b", false],
          ],
          [],
        ),
      ),
    ).toBe(0);
    expect(firstChangedStop(item([], []))).toBe(0);
  });
});

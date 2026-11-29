import { describe, expect, it } from "vitest";
import type { CardSummary } from "../shared/model/actions";
import type { ScreenAction } from "../shared/model/responses";
import {
  compareCardId,
  comparedAt,
  deckItems,
  deckParts,
  firstChangedStop,
  pickVersion,
  scrollLeftToShow,
  stopMarks,
  versionRuns,
  type DeckItem,
  type DeckPart,
} from "../apps/ui/client/src/deckItems";

describe("versionRuns", () => {
  it("merges versions with the same card_id into one run, splitting only where it changes, absent versions included", () => {
    const table: [(number | null)[], [number, number][]][] = [
      [[1], [[0, 0]]],
      [[1, 1, 1], [[0, 2]]],
      [
        [1, 2, 2],
        [
          [0, 0],
          [1, 2],
        ],
      ],
      [
        [1, 1, 2],
        [
          [0, 1],
          [2, 2],
        ],
      ],
      [
        [null, null, 3],
        [
          [0, 1],
          [2, 2],
        ],
      ],
      [
        [1, 2, null, null],
        [
          [0, 0],
          [1, 1],
          [2, 3],
        ],
      ],
      [
        [1, null, 1],
        [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      ],
    ];
    for (const [ids, runs] of table) {
      expect(versionRuns(ids).map(({ from, to }) => [from, to])).toEqual(runs);
    }
  });
});

describe("scrollLeftToShow", () => {
  it("moves the least to show the targets: all when they fit one view, else the first, and not at all when already in view", () => {
    const t = (left: number, right: number) => ({ left, right });
    const table: [{ left: number; right: number }[], number, number, number][] =
      [
        [[], 30, 100, 30],
        [[t(10, 40)], 0, 100, 0],
        [[t(150, 180)], 0, 100, 80],
        [[t(10, 40)], 120, 100, 10],
        [[t(150, 180), t(10, 40)], 0, 200, 0],
        [[t(150, 180), t(10, 40)], 300, 200, 10],
        [[t(250, 280), t(10, 40)], 0, 100, 180],
        [[t(250, 280), t(10, 40)], 400, 100, 250],
      ];
    for (const [targets, scrollLeft, viewWidth, expected] of table) {
      expect(scrollLeftToShow(scrollLeft, viewWidth, targets)).toBe(expected);
    }
  });
});

describe("pickVersion", () => {
  it("picks the current version for a run that holds it, and the first version of the range otherwise", () => {
    const table: [{ from: number; to: number }, number, number][] = [
      [{ from: 0, to: 0 }, 2, 0],
      [{ from: 0, to: 1 }, 2, 0],
      [{ from: 1, to: 2 }, 2, 2],
      [{ from: 2, to: 2 }, 2, 2],
      [{ from: 0, to: 3 }, 3, 3],
      [{ from: 3, to: 5 }, 2, 3],
    ];
    for (const [run, currentAt, picked] of table) {
      expect(pickVersion(run, currentAt)).toBe(picked);
    }
  });
});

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
    expect(stopMarks(x, new Set())).toHaveLength(3);
    expect(stopMarks(x, new Set(["y"]))).toHaveLength(4);
    expect(stopMarks(item([], [["x", null]]), new Set())).toHaveLength(1);
  });

  it("marks the cards that changed since the last seen version, whatever the card's own changed says, and nothing when none did", () => {
    const cards: [string, boolean][] = [
      ["a", false],
      ["b", true],
      ["c", true],
    ];
    expect(stopMarks(item(cards, [["x", "a"]]), new Set(["x"]))).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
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
      ),
    ).toEqual([false, false, false]);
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

describe("comparedAt", () => {
  const item = (
    chain: number[],
    seenThrough: number | null,
    comparedWith: number | null,
  ) =>
    ({
      seq: chain.at(-1),
      chain,
      seen_through: seenThrough,
      compared_with: comparedWith,
    }) as unknown as ScreenAction;

  it("is -1 when the server found no compared version", () => {
    expect(comparedAt(item([3, 5, 8], null, null))).toBe(-1);
    expect(comparedAt(item([8], 8, null))).toBe(-1);
    expect(comparedAt(item([3, 5, 8], 8, null))).toBe(-1);
  });

  it("is the place of the compared version in the chain", () => {
    expect(comparedAt(item([3, 5, 8], 5, 5))).toBe(1);
    expect(comparedAt(item([3, 5, 8], 3, 3))).toBe(0);
  });

  it("follows the compared version of the server, not the seen_through, when the newest version itself was seen", () => {
    expect(comparedAt(item([3, 5, 8], 8, 3))).toBe(0);
  });
});

describe("compareCardId", () => {
  const item = {
    seq: 8,
    chain: [3, 5, 8],
    seen_through: 5,
    compared_with: 5,
    changed_since_seen: [10],
  } as unknown as ScreenAction;
  const card = (cardId: number) => ({ card_id: cardId }) as CardSummary;

  it("gives the card of the compared version for a changed card of the newest version, and no mark otherwise", () => {
    const table: {
      name: string;
      item?: ScreenAction;
      card: CardSummary;
      cardIds: (number | null)[] | undefined;
      past: boolean;
      expected: number | null;
    }[] = [
      {
        name: "changed card",
        card: card(10),
        cardIds: [1, 2, 10],
        past: false,
        expected: 2,
      },
      {
        name: "an earlier version is selected",
        card: card(10),
        cardIds: [1, 2, 10],
        past: true,
        expected: null,
      },
      {
        name: "card is not changed (also when it has the outline mark)",
        card: card(11),
        cardIds: [1, 2, 11],
        past: false,
        expected: null,
      },
      {
        name: "history is not read yet",
        card: card(10),
        cardIds: undefined,
        past: false,
        expected: null,
      },
      {
        name: "compared version has no such card",
        card: card(10),
        cardIds: [1, null, 10],
        past: false,
        expected: null,
      },
      {
        name: "no compared version",
        item: { ...item, seen_through: null, compared_with: null },
        card: card(10),
        cardIds: [1, 2, 10],
        past: false,
        expected: null,
      },
    ];
    for (const t of table) {
      expect(
        compareCardId(t.item ?? item, t.card, t.cardIds, t.past),
        t.name,
      ).toBe(t.expected);
    }
  });
});

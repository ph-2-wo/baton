import { describe, expect, it } from "vitest";
import { ANSWER_STOP } from "../apps/ui/client/src/deckItems";
import { actionRow, requestRow } from "../apps/ui/client/src/rows";
import { viewPick } from "../apps/ui/client/src/versionPick";
import {
  cardAt,
  choiceChanges,
  isAnswerChanged,
  lastContent,
  viewedRow,
} from "../apps/ui/client/src/viewedRow";
import { itemAt } from "../shared/diff";
import type { CardSummary } from "../shared/model/actions";
import type {
  EarlierVersion,
  ScreenAction,
  ScreenRequest,
} from "../shared/model/responses";

const card = (key: string, cardId: number): CardSummary => ({
  key,
  card_id: cardId,
  label: `${key}${cardId}`,
  parts: ["text"],
  changed: false,
  content: {
    title: `${key}${cardId}`,
    parts: [{ part: "text", body: `${key}${cardId}` }],
  },
});

const choice = (label: string, recommended = false) => ({
  key: label,
  label,
  recommended,
});

const fields = (seq: number, cards: CardSummary[]) => ({
  seq,
  title: `t${seq}`,
  question: `q${seq}`,
  choices: [choice("go", true), choice("back")],
  on_ok: "ok",
  on_ng: "ng",
  decisions: [],
  cards,
});

const version = (
  seq: number,
  cards: CardSummary[],
  over: object = {},
): EarlierVersion =>
  ({
    item_kind: "action",
    ...fields(seq, cards),
    ...over,
  }) as unknown as EarlierVersion;

const now = (cards: CardSummary[], over: object = {}): ScreenAction =>
  ({
    ...fields(8, cards),
    chain: [1, 3, 8],
    seen_through: 3,
    compared_with: 3,
    changed_since_seen: [],
    older_cards: [],
    removed_cards: [],
    chain_comments: [],
    current: null,
    editable: true,
    ...over,
  }) as unknown as ScreenAction;

// how は N3 で、cost は N8 で変わり、risk は N3 で外れる。
const earlier = [
  version(1, [card("how", 1), card("risk", 2), card("cost", 3)]),
  version(3, [card("how", 4), card("cost", 3)]),
];
const current = now([card("how", 4), card("cost", 5)]);

const viewed = (view: number, base: number | null) =>
  viewedRow(actionRow(current), earlier, { view, base });

const marks = (view: number, base: number | null) => {
  const item = viewed(view, base)?.item;
  return (
    item && {
      with: item.compared_with,
      changed: item.changed_since_seen,
      older: item.older_cards,
      removed: item.removed_cards.map((r) => [r.key, r.removed_in]),
    }
  );
};

describe("viewPick", () => {
  it("compares an earlier version with the one before it, and the first with none", () => {
    expect(viewPick(current, 3)).toEqual({ view: 3, base: 1 });
    expect(viewPick(current, 1)).toEqual({ view: 1, base: null });
  });

  it("goes back to the version and the compared version the screen opened with for the current version", () => {
    expect(viewPick(current, 8)).toBeNull();
  });
});

describe("viewedRow", () => {
  it("marks the cards that changed since the version it is compared with, and with the outline the ones that changed before it", () => {
    expect(marks(8, 3)).toEqual({
      with: 3,
      changed: [5],
      older: [4],
      removed: [["risk", 3]],
    });
    expect(marks(8, 1)).toEqual({
      with: 1,
      changed: [4, 5],
      older: [],
      removed: [["risk", 3]],
    });
  });

  it("marks no card as changed when it is compared with none", () => {
    expect(marks(8, null)).toMatchObject({ with: null, changed: [] });
  });

  it("shows an earlier version with its own title, cards and number, and only the cards removed by then", () => {
    expect(marks(3, 1)).toEqual({
      with: 1,
      changed: [4],
      older: [],
      removed: [["risk", 3]],
    });
    expect(marks(1, null)?.removed).toEqual([]);
    expect(viewed(1, null)).toMatchObject({
      label: "N1",
      q: "q1",
      a: "t1",
      item: { editable: false },
    });
  });

  it("keeps the place of the row and the mark of a row that left the list", () => {
    const row = { ...actionRow(current), gone: true as const };
    expect(viewedRow(row, earlier, { view: 1, base: null })).toMatchObject({
      id: "action-8",
      gone: true,
    });
  });

  it("gives an earlier version the last reply of the user, not the withdrawal of the agent after it", () => {
    const withDecisions = (decisions: object[]) =>
      viewedRow(
        actionRow(current),
        [version(1, [], { decisions }), itemAt(earlier, 1)],
        { view: 1, base: null },
      )?.item.current;
    const user = { actor: "user", kind: "withdrawn", choice_key: "back" };
    const agent = { actor: "agent", kind: "withdrawn", choice_key: null };
    expect(withDecisions([user, agent])).toEqual(user);
    expect(withDecisions([agent])).toBeNull();
  });

  it("is null while the version is not read yet", () => {
    expect(
      viewedRow(actionRow(current), [], { view: 1, base: null }),
    ).toBeNull();
  });

  it("shows an earlier version of a request", () => {
    const request = {
      ...now([card("how", 4)]),
      type: "work",
    } as unknown as ScreenRequest;
    const before = version(3, [card("how", 1)], { item_kind: "request" });
    expect(
      viewedRow(requestRow(request), [before], { view: 3, base: null }),
    ).toMatchObject({ kind: "request", label: "N3" });
  });
});

describe("lastContent", () => {
  it("is the content of a removed card in the last version that had it", () => {
    const item = now([card("cost", 5)]);
    expect(lastContent(item, earlier, "how")?.title).toBe("how4");
    expect(lastContent(item, earlier, "risk")?.title).toBe("risk2");
  });
});

describe("choiceChanges / isAnswerChanged", () => {
  const base = itemAt(earlier, 1);

  it("adds the choices the compared version did not have or did not recommend, and lists the ones it alone had", () => {
    const item = now([], {
      choices: [choice("go"), choice("back"), choice("wait")],
    });
    const { added, gone } = choiceChanges(item, base);
    expect([...added]).toEqual(["go", "wait"]);
    expect(gone).toEqual([]);
    expect(
      choiceChanges(now([], { choices: [choice("go", true)] }), base).gone.map(
        (c) => c.key,
      ),
    ).toEqual(["back"]);
  });

  it("says the answer changed for a choice or for what happens on ok or ng, and not without a compared version", () => {
    expect(isAnswerChanged(now([]), base)).toBe(false);
    expect(isAnswerChanged(now([], { on_ng: "x" }), base)).toBe(true);
    expect(isAnswerChanged(now([], { choices: [] }), base)).toBe(true);
    expect(isAnswerChanged(now([], { on_ng: "x" }), undefined)).toBe(false);
  });
});

describe("cardAt", () => {
  const versions = [...earlier, current];
  const across = (stop: string) =>
    versions.map((v, i) => cardAt(v, earlier[i - 1], stop));

  it("says in which versions a card changed from the version before, was added or was not there", () => {
    expect(across("how")).toEqual(["same", "changed", "same"]);
    expect(across("cost")).toEqual(["same", "same", "changed"]);
    expect(across("risk")).toEqual(["same", "absent", "absent"]);
    expect(cardAt(itemAt(earlier, 0), itemAt(earlier, 1), "risk")).toBe(
      "changed",
    );
  });

  it("says the answer card changed when a choice or an effect did, and not when only the question did", () => {
    const at = (over: object) =>
      cardAt(
        now([], { question: "q3", ...over }),
        itemAt(earlier, 1),
        ANSWER_STOP,
      );
    expect(at({})).toBe("same");
    expect(at({ question: "別の問い" })).toBe("same");
    expect(at({ choices: [] })).toBe("changed");
    expect(at({ on_ok: "x" })).toBe("changed");
  });
});

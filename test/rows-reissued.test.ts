import { describe, expect, it } from "vitest";
import { openingPlace, rowHolding, type Row } from "../apps/ui/client/src/rows";

const EMPTY = { kind: "empty", id: "", item: null } as unknown as Row;

const reissuedLane = (): Row[] =>
  [
    {
      kind: "action",
      id: "action-3",
      label: "N3",
      item: { seq: 3, chain: [1, 3] },
    },
    {
      kind: "action",
      id: "action-2",
      label: "N2",
      item: { seq: 2, chain: [2] },
    },
  ] as unknown as Row[];

describe("rowHolding", () => {
  it("returns the row of the current version for a seq that was reissued", () => {
    expect(rowHolding(reissuedLane(), "action", 1)?.id).toBe("action-3");
  });

  it("prefers the row whose own seq is asked, then does not cross kinds", () => {
    expect(rowHolding(reissuedLane(), "action", 3)?.id).toBe("action-3");
    expect(rowHolding(reissuedLane(), "request", 1)).toBeUndefined();
  });
});

describe("openingPlace with a reissued version in the URL", () => {
  const lanes = { A: reissuedLane(), R: [EMPTY] };

  const open = (url: string) =>
    openingPlace(lanes, "all", new URLSearchParams(url));

  it("opens the current version for the number of an earlier one", () => {
    expect(open("scope=all&at=N1&kind=action")).toMatchObject({
      at: { A: "action-3" },
      picks: {},
    });
  });

  it("opens the earlier version that version names", () => {
    expect(open("scope=all&at=N1&kind=action&version=N1")).toMatchObject({
      at: { A: "action-3" },
      picks: { "action-3": { view: 1, base: null } },
    });
  });

  it("opens the current version when version names it, or a number that is not one of its versions", () => {
    expect(open("at=N3&version=N3").picks).toEqual({});
    expect(open("at=N3&version=N2").picks).toEqual({});
    expect(open("at=N3&version=x").picks).toEqual({});
  });
});

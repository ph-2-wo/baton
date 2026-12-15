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
  const url = "scope=all&at=N1&kind=action";
  const lanes = { A: reissuedLane(), R: [EMPTY] };

  it("opens the row of the current version and pins the version in the URL", () => {
    const o = openingPlace(lanes, "all", new URLSearchParams(url));
    expect(o.at.A).toBe("action-3");
    expect(o.pin).toEqual({ kind: "action", seq: 1 });
  });

  it("pins nothing when the URL names the current version", () => {
    const o = openingPlace(lanes, "all", new URLSearchParams("at=N3"));
    expect(o).toMatchObject({ pin: null });
    expect(o.at.A).toBe("action-3");
  });
});

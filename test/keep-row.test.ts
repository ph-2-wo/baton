import { describe, expect, it } from "vitest";
import { keepRows } from "../apps/ui/client/src/keptRows";
import type { Row } from "../apps/ui/client/src/rows";

const EMPTY = { kind: "empty", id: "", item: null } as unknown as Row;
const rows = (ids: string[]) =>
  ids.length
    ? ids.map((id) => ({ kind: "action", id, item: {} }) as unknown as Row)
    : [EMPTY];

const kept = (before: string[], after: string[], ids: string[]) =>
  keepRows(rows(before), rows(after), ids).map((r) =>
    r.gone ? `${r.id}(gone)` : r.id,
  );

describe("keepRows, when the rows are read again without the user", () => {
  it("returns the new rows as they are when the row is still there", () => {
    expect(kept(["A1", "A2", "A3"], ["A2", "A3", "A4"], ["A2"])).toEqual([
      "A2",
      "A3",
      "A4",
    ]);
  });

  it("keeps a row that went away, marked, after the last row before it that is still there", () => {
    expect(kept(["A1", "A2", "A3", "A4"], ["A1", "A4", "A5"], ["A3"])).toEqual([
      "A1",
      "A3(gone)",
      "A4",
      "A5",
    ]);
  });

  it("keeps it first when no row before it is left", () => {
    expect(kept(["A1", "A2"], ["A2", "A3"], ["A1"])).toEqual([
      "A1(gone)",
      "A2",
      "A3",
    ]);
  });

  it("keeps it alone when every row went away", () => {
    expect(kept(["A1", "A2"], [], ["A2"])).toEqual(["A2(gone)"]);
  });

  it("keeps nothing for the empty row or a row it never had", () => {
    expect(kept([], ["A1"], [""])).toEqual(["A1"]);
    expect(kept(["A1"], ["A2"], ["A9"])).toEqual(["A2"]);
  });

  it.each([
    { name: "in the order of the rows", ids: ["A2", "A4"] },
    { name: "in the reverse order", ids: ["A4", "A2"] },
  ])(
    "keeps several rows that went away in their old order, given $name",
    ({ ids }) => {
      expect(kept(["A1", "A2", "A3", "A4", "A5"], ["A1", "A5"], ids)).toEqual([
        "A1",
        "A2(gone)",
        "A4(gone)",
        "A5",
      ]);
    },
  );

  it("keeps two rows next to each other that went away, in their old order, before the rows still there", () => {
    expect(kept(["A1", "A2", "A3"], ["A3"], ["A1", "A2"])).toEqual([
      "A1(gone)",
      "A2(gone)",
      "A3",
    ]);
  });
});

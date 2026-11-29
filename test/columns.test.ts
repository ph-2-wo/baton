import { describe, expect, it } from "vitest";
import { fillColumns } from "../apps/ui/client/src/columns";

describe("fillColumns", () => {
  it("adds each image to the lower column, the left one on a tie", () => {
    expect(fillColumns([2, 0.5, 0.5, 0.5])).toEqual([[0], [1, 2, 3]]);
    expect(fillColumns([1, 1, 1, 1, 1])).toEqual([
      [0, 2, 4],
      [1, 3],
    ]);
  });

  it("goes back to the left once the right column becomes the taller one", () => {
    expect(fillColumns([0.5, 2, 0.5, 0.5, 0.5, 1])).toEqual([
      [0, 2, 3, 4, 5],
      [1],
    ]);
  });

  it("places every image exactly once, in the original order within each column", () => {
    const cols = fillColumns([0.7, 1.3, 0.4, 2, 0.9, 1.1, 0.6, 1.5]);
    for (const items of cols) {
      expect(items).toEqual(items.toSorted((a, b) => a - b));
    }
    expect(cols.flat().toSorted((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it("returns empty columns for no images", () => {
    expect(fillColumns([])).toEqual([[], []]);
  });
});

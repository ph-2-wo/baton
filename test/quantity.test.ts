import { describe, expect, it } from "vitest";
import { MAX_TICKS, barScale } from "../apps/ui/client/src/quantity";

describe("barScale", () => {
  it("puts the right end at the first tick at or above the largest value, with ticks of 1, 2 or 5 times a power of ten", () => {
    const table: [number[], number, number[]][] = [
      [[241, 508, 670, 1253, 1269, 691], 1500, [0, 500, 1000, 1500]],
      [[3], 3, [0, 1, 2, 3]],
      [[7], 8, [0, 2, 4, 6, 8]],
      [[100], 100, [0, 50, 100]],
      [[0.3, 0.1], 0.3, [0, 0.1, 0.2, 0.3]],
      [[1_234_567], 1_500_000, [0, 500_000, 1_000_000, 1_500_000]],
    ];
    for (const [values, top, ticks] of table) {
      expect(barScale(values)).toEqual({ top, ticks });
    }
  });

  it("covers the largest value with at most MAX_TICKS intervals", () => {
    for (const v of [1, 9, 11, 99, 101, 333, 999, 1001, 4321, 77_777]) {
      const { top, ticks } = barScale([v]);
      expect(top).toBeGreaterThanOrEqual(v);
      expect(ticks.length - 1).toBeLessThanOrEqual(MAX_TICKS);
    }
  });

  it("gives a scale of 0 to 1 when every value is 0", () => {
    expect(barScale([0, 0])).toEqual({ top: 1, ticks: [0, 1] });
  });
});

import { describe, expect, it } from "vitest";
import {
  laneReInitTarget,
  railAt,
  railRelease,
  reInitTarget,
  slotHeight,
  stopAt,
} from "../apps/ui/client/src/stopPositions";

describe("laneReInitTarget", () => {
  it("does not move a lane while it is hidden with no height, even when its place was squashed to the first", () => {
    expect(laneReInitTarget({ height: 0, index: 2, current: 0 })).toBeNull();
  });

  it("moves a lane that is shown again, or was made hidden, back to the row the screen holds", () => {
    expect(laneReInitTarget({ height: 600, index: 2, current: 0 })).toBe(2);
  });

  it("keeps the place on a rebuild that leaves it at the row the screen holds", () => {
    expect(laneReInitTarget({ height: 600, index: 2, current: 2 })).toBeNull();
  });
});

describe("stopAt", () => {
  it("picks the stop under the finger on a bar of equal stops, and the first or last beyond its ends", () => {
    const table: [number, number][] = [
      [100, 0],
      [149, 0],
      [150, 1],
      [250, 3],
      [299, 3],
      [40, 0],
      [400, 3],
    ];
    for (const [x, want] of table) {
      expect(stopAt(x, 100, 200, 4), `x=${x}`).toBe(want);
    }
    expect(stopAt(150, 100, 200, 1)).toBe(0);
  });
});

describe("slotHeight", () => {
  it("gives each row of the rail 26px, squeezed to fit in 80% of the lane but never below 12px", () => {
    const table: [number, number][] = [
      [2, 26],
      [15, 26],
      [20, 20],
      [25, 16],
      [40, 12],
    ];
    for (const [count, want] of table) {
      expect(slotHeight(500, count), `count=${count}`).toBe(want);
    }
    expect(slotHeight(0, 5)).toBe(12);
  });
});

describe("railAt", () => {
  it("picks the row under the finger on a rail of equal rows, and -1 to the right of, above or below the list", () => {
    const box = { top: 100, bottom: 300, right: 32 };
    const table: [number, number, number][] = [
      [10, 100, 0],
      [10, 149, 0],
      [10, 150, 1],
      [10, 250, 3],
      [10, 300, 3],
      [32, 200, 2],
      [0, 200, 2],
      [33, 200, -1],
      [10, 99, -1],
      [10, 301, -1],
    ];
    for (const [x, y, want] of table) {
      expect(railAt(x, y, box, 4), `x=${x} y=${y}`).toBe(want);
    }
    expect(railAt(10, 200, box, 0)).toBe(-1);
  });
});

describe("railRelease", () => {
  it("goes to the row the finger left, but not from outside the list or from the row already shown", () => {
    expect(railRelease(3, 1)).toBe(3);
    expect(railRelease(0, 2)).toBe(0);
    expect(railRelease(-1, 2)).toBeNull();
    expect(railRelease(2, 2)).toBeNull();
  });
});

describe("reInitTarget", () => {
  const none = { width: 360, kept: 2, current: 2, opened: -1, closed: false };

  it("does not move a deck while it is hidden with no width, even when its place was squashed to the first", () => {
    expect(reInitTarget({ ...none, width: 0, current: 0 })).toBeNull();
  });

  it("moves a deck that is shown again back to the place it was left at, which is the opening stop for a deck made hidden", () => {
    expect(reInitTarget({ ...none, current: 0 })).toBe(2);
    expect(reInitTarget({ ...none, kept: 3, current: 0 })).toBe(3);
  });

  it("keeps the place on a rebuild with nothing to do, such as a resize while shown", () => {
    expect(reInitTarget(none)).toBeNull();
  });

  it("moves to a removed card that was opened, and back to the card before when one was closed", () => {
    expect(reInitTarget({ ...none, opened: 4 })).toBe(4);
    expect(reInitTarget({ ...none, closed: true })).toBe(1);
    expect(reInitTarget({ ...none, kept: 0, current: 0, closed: true })).toBe(
      0,
    );
  });
});

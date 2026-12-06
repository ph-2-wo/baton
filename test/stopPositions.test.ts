import { describe, expect, it } from "vitest";
import {
  laneReInitTarget,
  railAt,
  railPlace,
  railScrollMax,
  railScrollTo,
  railScrollVelocity,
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
  it("gives each row of the rail 26px, squeezed to fit in 80% of the height but never below 24px", () => {
    const table: [number, number][] = [
      [2, 26],
      [15, 26],
      [16, 25],
      [17, 24],
      [40, 24],
    ];
    for (const [count, want] of table) {
      expect(slotHeight(500, count), `count=${count}`).toBe(want);
    }
    expect(slotHeight(0, 5)).toBe(24);
  });
});

describe("railPlace", () => {
  const frame = { top: 0, height: 800 };
  it("keeps the rail at the middle of the frame whatever the height of the head above the lane", () => {
    for (const laneTop of [100, 160, 240]) {
      const lane = { top: laneTop, height: 740 - laneTop };
      const { top, slot } = railPlace(frame, lane, 5);
      expect(slot, `laneTop=${laneTop}`).toBe(26);
      expect(laneTop + top + (slot * 5) / 2, `laneTop=${laneTop}`).toBe(400);
    }
  });
  it("slides the rail up to the bottom of the lane, then down to the top, when the middle of the frame does not fit", () => {
    expect(railPlace(frame, { top: 0, height: 420 }, 5)).toEqual({
      top: 290,
      height: 130,
      slot: 26,
    });
    expect(railPlace(frame, { top: 500, height: 240 }, 5)).toEqual({
      top: 0,
      height: 130,
      slot: 26,
    });
  });
  it("squeezes the rows to the lane only when the rail sized by the frame does not fit in the lane, and cuts the rail to the lane when even the smallest rows do not fit", () => {
    expect(railPlace(frame, { top: 300, height: 400 }, 40)).toEqual({
      top: 0,
      height: 400,
      slot: 24,
    });
    expect(railPlace(frame, { top: 100, height: 640 }, 25).slot).toBe(25.6);
  });
});

describe("railScrollTo", () => {
  const place = { top: 0, height: 120, slot: 12 };
  it("puts the current row at the middle of the cut rail, but never scrolls past the first or the last row", () => {
    expect(railScrollMax(place, 30)).toBe(240);
    const table: [number, number][] = [
      [0, 0],
      [4, 0],
      [15, 126],
      [29, 240],
    ];
    for (const [index, want] of table) {
      expect(railScrollTo(place, 30, index), `index=${index}`).toBe(want);
    }
    expect(railScrollTo(place, 10, 9)).toBe(0);
  });
});

describe("railScrollVelocity", () => {
  it("scrolls while the finger is in or beyond the top or bottom 20% of the rail and there are rows hidden on that side", () => {
    const table: [number, number, number][] = [
      [250, 100, 0],
      [120, 100, 0],
      [80, 100, -315],
      [380, 100, 0],
      [420, 100, 315],
      [0, 100, -750],
      [500, 100, 750],
      [0, 0, 0],
      [500, 400, 0],
      [-1, 100, -750],
      [-200, 100, -750],
      [501, 100, 750],
      [-1, 0, 0],
    ];
    for (const [y, scroll, want] of table) {
      expect(
        railScrollVelocity(y, 500, scroll, 400),
        `y=${y} scroll=${scroll}`,
      ).toBe(want);
    }
  });
  it("moves 1.5 rail heights a second at the deepest point, kept between 315 and 1575 px a second", () => {
    expect(railScrollVelocity(499, 500, 0, 400)).toBeCloseTo(742.5);
    expect(railScrollVelocity(401, 500, 0, 400)).toBe(315);
    expect(railScrollVelocity(3000, 3000, 0, 400)).toBe(1575);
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

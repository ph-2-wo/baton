import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearsSelection,
  createHoldGuard,
  HOLD_MS,
  HOLD_SLOP,
  SEL_MARGIN,
  selectionPlace,
  startsDrag,
} from "../apps/ui/client/src/deckGuard";

const RECTS = [{ left: 100, right: 200, top: 50, bottom: 70 }];

describe("selectionPlace", () => {
  it("is none when nothing is selected", () => {
    expect(selectionPlace(150, 60, null)).toBe("none");
  });

  it("is on when the finger is inside the selected range", () => {
    expect(selectionPlace(150, 60, RECTS)).toBe("on");
  });

  it("counts the margin around the range, where the selection handles are, as on", () => {
    expect(selectionPlace(200 + SEL_MARGIN, 60, RECTS)).toBe("on");
    expect(selectionPlace(100 - SEL_MARGIN, 60, RECTS)).toBe("on");
    expect(selectionPlace(150, 70 + SEL_MARGIN, RECTS)).toBe("on");
    expect(selectionPlace(150, 50 - SEL_MARGIN, RECTS)).toBe("on");
  });

  it("is off beyond the margin", () => {
    expect(selectionPlace(200 + SEL_MARGIN + 1, 60, RECTS)).toBe("off");
    expect(selectionPlace(150, 70 + SEL_MARGIN + 1, RECTS)).toBe("off");
  });

  it("is on when the finger is in any of the rectangles of a range over several lines", () => {
    const lines = [...RECTS, { left: 10, right: 90, top: 100, bottom: 120 }];
    expect(selectionPlace(50, 110, lines)).toBe("on");
  });
});

describe("what a finger placed with a selection does", () => {
  it("does not drag the deck when placed on the range", () => {
    expect(startsDrag("on")).toBe(false);
    expect(clearsSelection("on")).toBe(false);
  });

  it("clears the selection and drags the deck when placed outside the range", () => {
    expect(startsDrag("off")).toBe(true);
    expect(clearsSelection("off")).toBe(true);
  });

  it("drags the deck and clears nothing when nothing is selected", () => {
    expect(startsDrag("none")).toBe(true);
    expect(clearsSelection("none")).toBe(false);
  });
});

describe("createHoldGuard", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holds back a finger that stayed put for HOLD_MS and then moves", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS);
    expect(g.touchMove(130, 100)).toBe(true);
  });

  it("lets a finger through that moves before HOLD_MS", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS - 1);
    expect(g.touchMove(130, 100)).toBe(false);
  });

  it("does not hold back a finger that moved beyond HOLD_SLOP, even after HOLD_MS", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    expect(g.touchMove(100 + HOLD_SLOP + 1, 100)).toBe(false);
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(g.touchMove(200, 100)).toBe(false);
  });

  it("still counts a finger as held after small tremors within HOLD_SLOP", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    expect(g.touchMove(100 + HOLD_SLOP, 100)).toBe(false);
    vi.advanceTimersByTime(HOLD_MS);
    expect(g.touchMove(160, 100)).toBe(true);
  });

  it("starts fresh with the next finger after all fingers are lifted", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS);
    g.touchEnd(0);
    g.touchStart(1, 100, 100);
    expect(g.touchMove(130, 100)).toBe(false);
  });

  it("starts fresh after a cancel", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS);
    g.touchCancel();
    expect(g.touchMove(130, 100)).toBe(false);
  });

  it("does not restart the wait when a second finger lands", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS - 100);
    g.touchStart(2, 300, 300);
    vi.advanceTimersByTime(100);
    expect(g.touchMove(130, 100)).toBe(true);
  });

  it("keeps the held state of the remaining finger when one finger lifts", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    vi.advanceTimersByTime(HOLD_MS);
    g.touchStart(2, 300, 300);
    g.touchEnd(1);
    expect(g.touchMove(130, 100)).toBe(true);
  });

  it("keeps waiting for the remaining finger when a second finger lands and lifts before HOLD_MS", () => {
    const g = createHoldGuard();
    g.touchStart(1, 100, 100);
    g.touchStart(2, 300, 300);
    g.touchEnd(1);
    vi.advanceTimersByTime(HOLD_MS);
    expect(g.touchMove(130, 100)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { atEdge, swipeStep, swipeStepFrom } from "../apps/ui/client/src/swipe";

describe("swipeStep", () => {
  it("goes to the next one when pulled up by 60px or more with the body at its bottom", () => {
    expect(swipeStep(0, -60, 300, 300, 300)).toBe(1);
    expect(swipeStep(0, -59, 300, 300, 300)).toBe(0);
  });

  it("goes to the previous one when pulled down with the body at its top", () => {
    expect(swipeStep(0, 80, 0, 0, 300)).toBe(-1);
  });

  it("always steps on a card whose body does not scroll", () => {
    expect(swipeStep(0, -80, 0, 0, 0)).toBe(1);
    expect(swipeStep(0, 80, 0, 0, 0)).toBe(-1);
  });

  it("does not step when the body is not at the edge on release", () => {
    expect(swipeStep(0, -200, 0, 100, 300)).toBe(0);
    expect(swipeStep(0, 200, 300, 200, 300)).toBe(0);
  });

  it("counts only the pull beyond what the body scrolled", () => {
    expect(swipeStep(0, -120, 200, 300, 300)).toBe(0);
    expect(swipeStep(0, -180, 200, 300, 300)).toBe(1);
  });

  it("counts the iOS bounce beyond the edge as being at the edge", () => {
    expect(swipeStep(0, -100, 300, 340, 300)).toBe(1);
    expect(swipeStep(0, 100, 0, -30, 300)).toBe(-1);
  });

  it("does not step on a mostly horizontal swipe", () => {
    expect(swipeStep(100, -100, 300, 300, 300)).toBe(0);
    expect(swipeStep(50, -100, 300, 300, 300)).toBe(1);
  });
});

describe("swipeStepFrom", () => {
  it("steps by distance and direction alone when the finger was placed outside the body", () => {
    expect(swipeStepFrom(0, -60, 100, 100, 300, false)).toBe(1);
    expect(swipeStepFrom(0, 60, 100, 100, 300, false)).toBe(-1);
    expect(swipeStepFrom(0, -59, 100, 100, 300, false)).toBe(0);
  });

  it("does not step on a mostly horizontal swipe placed outside the body", () => {
    expect(swipeStepFrom(100, -100, 0, 0, 0, false)).toBe(0);
  });

  it("steps when the finger was placed on the body already at the edge in the direction of travel", () => {
    expect(swipeStepFrom(0, -80, 300, 300, 300, true)).toBe(1);
    expect(swipeStepFrom(0, 80, 0, 0, 300, true)).toBe(-1);
    expect(swipeStepFrom(0, -80, 298, 298, 300, true)).toBe(1);
    expect(swipeStepFrom(0, -80, 340, 340, 300, true)).toBe(1);
  });

  it("does not step when the finger scrolled the body to the edge and kept going", () => {
    expect(swipeStepFrom(0, -380, 0, 300, 300, true)).toBe(0);
    expect(swipeStepFrom(0, 380, 300, 0, 300, true)).toBe(0);
  });

  it("does not step when the finger was placed on the body at the opposite edge", () => {
    expect(swipeStepFrom(0, -80, 0, 0, 300, true)).toBe(0);
    expect(swipeStepFrom(0, 80, 300, 300, 300, true)).toBe(0);
  });

  it("keeps the 60px rule for a finger placed on the body at the edge", () => {
    expect(swipeStepFrom(0, -59, 300, 300, 300, true)).toBe(0);
  });
});

describe("atEdge", () => {
  it("tells whether the body is at the edge in the wheel's direction", () => {
    expect(atEdge({ top: 298, max: 300 }, true)).toBe(true);
    expect(atEdge({ top: 200, max: 300 }, true)).toBe(false);
    expect(atEdge({ top: 0, max: 300 }, false)).toBe(true);
    expect(atEdge({ top: 1, max: 300 }, false)).toBe(false);
    expect(atEdge({ top: 0, max: 0 }, true)).toBe(true);
  });
});

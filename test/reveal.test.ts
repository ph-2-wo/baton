import { describe, expect, it } from "vitest";
import {
  FOLLOW_MS,
  followGrowth,
  scrollTopToReveal,
} from "../apps/ui/client/src/reveal";

const VIEW = 300;
const pressed = { top: 400, bottom: 440 };

describe("scrollTopToReveal", () => {
  it("does not move when the opened box is already in view", () => {
    expect(
      scrollTopToReveal(200, VIEW, pressed, { top: 440, bottom: 480 }),
    ).toBe(200);
  });

  it("moves down just enough to bring the bottom of a box lower than the view into view", () => {
    expect(
      scrollTopToReveal(200, VIEW, pressed, { top: 440, bottom: 540 }),
    ).toBe(240);
  });

  it("stops where the pressed element sits at the top of the view when the box is taller than the view", () => {
    expect(
      scrollTopToReveal(200, VIEW, pressed, { top: 440, bottom: 1200 }),
    ).toBe(400);
  });

  it("does not move up when the pressed element is already above the top of the view", () => {
    expect(
      scrollTopToReveal(420, VIEW, pressed, { top: 440, bottom: 1200 }),
    ).toBe(420);
  });
});

const watch = { openedAt: 1000, height: 120 };

describe("followGrowth", () => {
  it("reveals again when the box grew taller before FOLLOW_MS has passed", () => {
    expect(followGrowth(watch, 1000 + FOLLOW_MS - 1, 400)).toBe("reveal");
  });

  it.each([
    { what: "kept its height", height: 120 },
    { what: "shrank", height: 80 },
  ])("does nothing when the box $what", ({ height }) => {
    expect(followGrowth(watch, 1500, height)).toBe("keep");
  });

  it("stops watching once FOLLOW_MS has passed since opening, even if the box grew", () => {
    expect(followGrowth(watch, 1000 + FOLLOW_MS, 400)).toBe("stop");
  });
});

import { describe, expect, it } from "vitest";
import type { ScreenAction } from "../shared/model/responses";
import { openedViewIndex } from "../apps/ui/client/src/openedVersion";

const item = (chain: number[]) => ({ chain }) as unknown as ScreenAction;

describe("openedViewIndex", () => {
  it("returns the index in the chain of the version that was opened", () => {
    expect(
      openedViewIndex(item([1, 3, 5]), "action", { kind: "action", seq: 3 }),
    ).toBe(1);
  });

  it("returns null with nothing opened, for another kind, for the current version, and for a seq not in the chain", () => {
    const i = item([1, 3]);
    expect(openedViewIndex(i, "action", null)).toBeNull();
    expect(
      openedViewIndex(i, "request", { kind: "action", seq: 1 }),
    ).toBeNull();
    expect(openedViewIndex(i, "action", { kind: "action", seq: 3 })).toBeNull();
    expect(openedViewIndex(i, "action", { kind: "action", seq: 9 })).toBeNull();
  });
});

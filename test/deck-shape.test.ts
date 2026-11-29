import { describe, expect, it } from "vitest";
import { deckMode } from "../apps/ui/client/src/deckShape";

const rowFor = (usable: number) => usable + 56;

describe("deckMode", () => {
  it("使える高さがカードの高さ 620px の 1.5 倍（930px）に足りないとき、横送りにする", () => {
    expect(deckMode(rowFor(929))).toBe("carousel");
  });

  it("使える高さがちょうど 930px のとき、Grid にする", () => {
    expect(deckMode(rowFor(930))).toBe("grid");
  });

  it("使える高さが 930px を超えるとき、Grid にする", () => {
    expect(deckMode(rowFor(1400))).toBe("grid");
  });

  it("カードの高さの 620px は超えるが 930px に足りないとき、横送りにする", () => {
    expect(deckMode(rowFor(700))).toBe("carousel");
  });

  it("低い窓でも、横送りにする", () => {
    expect(deckMode(rowFor(300))).toBe("carousel");
  });
});

// 値でなく何が増えると高くなるかを確かめるのは、shared/model/limits.ts の CARD_HEIGHT の係数を変えても落ちないようにするため。
import { describe, expect, it } from "vitest";
import { cardScreens } from "../shared/model/card-height";
import type { CardContent, Part } from "../shared/model/card";

const card = (...parts: Part[]): CardContent => ({ parts });
const text = (body: string): Part => ({ part: "text", body });
const diff = (lines: string[]): Part => ({
  part: "diff",
  file: "a.ts",
  diff: lines.join("\n"),
});
const mermaid = (body: string): Part => ({ part: "mermaid", body });
const quantity = (n: number): Part => ({
  part: "quantity",
  view: "bars",
  items: Array.from({ length: n }, (_, i) => ({ label: `l${i}`, value: i })),
});
const images = (n: number): Part => ({
  part: "image",
  images: Array.from({ length: n }, () => ({ image_id: "a".repeat(32) })),
});
const map: Part = { part: "map", mode: "place", q: "東京駅" };

describe("cardScreens", () => {
  it("is taller for a text part with more characters", () => {
    expect(cardScreens(card(text("あ".repeat(900))))).toBeGreaterThan(
      cardScreens(card(text("あ".repeat(300)))),
    );
  });

  it("is taller for a text part with more lines of the same characters", () => {
    const oneLine = "あ".repeat(20);
    const manyLines = Array.from({ length: 10 }, () => "あ".repeat(2)).join(
      "\n",
    );
    expect(cardScreens(card(text(manyLines)))).toBeGreaterThan(
      cardScreens(card(text(oneLine))),
    );
  });

  it("is taller for a diff with more lines", () => {
    const row = (n: number) => Array.from({ length: n }, () => "+ab");
    expect(cardScreens(card(diff(row(30))))).toBeGreaterThan(
      cardScreens(card(diff(row(5)))),
    );
  });

  it("is taller for a diff with long lines than for the same number of short lines", () => {
    const rows = (len: number) =>
      Array.from({ length: 10 }, () => `+${"a".repeat(len)}`);
    expect(cardScreens(card(diff(rows(120))))).toBeGreaterThan(
      cardScreens(card(diff(rows(4)))),
    );
  });

  it("does not count a trailing newline of a diff as a line", () => {
    expect(
      cardScreens(card({ part: "diff", file: "a.ts", diff: "+a\n+b\n" })),
    ).toBe(cardScreens(card(diff(["+a", "+b"]))));
  });

  it("gives a mermaid part the same height whatever its body", () => {
    expect(cardScreens(card(mermaid("flowchart TD\n A-->B")))).toBe(
      cardScreens(card(mermaid("x".repeat(500)))),
    );
  });

  it("is taller for a quantity part with more items, and for an image part with more images", () => {
    expect(cardScreens(card(quantity(12)))).toBeGreaterThan(
      cardScreens(card(quantity(2))),
    );
    expect(cardScreens(card(images(8)))).toBeGreaterThan(
      cardScreens(card(images(1))),
    );
  });

  it("is taller for every kind of part than for none of it", () => {
    for (const p of [
      text("a"),
      diff(["+a"]),
      mermaid("a"),
      quantity(1),
      images(1),
      map,
    ]) {
      expect(cardScreens(card(p))).toBeGreaterThan(0);
    }
  });

  it("is taller for two parts than for the two parts alone added up, by the gap between them", () => {
    const a = text("あ".repeat(100));
    const b = diff(["+a"]);
    expect(cardScreens(card(a, b))).toBeGreaterThan(
      cardScreens(card(a)) + cardScreens(card(b)),
    );
  });

  it("is in screens: a mermaid part is taller than one screen and shorter than two", () => {
    const s = cardScreens(card(mermaid("a")));
    expect(s).toBeGreaterThan(1);
    expect(s).toBeLessThan(2);
  });
});

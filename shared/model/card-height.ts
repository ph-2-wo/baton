// apps/ui/client のバンドルからも読むので、zod を読まない。
import { diffLines } from "../diff";
import type { CardContent, Part } from "./card";
import { CARD_HEIGHT, charLength } from "./limits";

const lineCount = (s: string) => s.split("\n").length;

function partPx(p: Part): number {
  const h = CARD_HEIGHT;
  switch (p.part) {
    case "text":
      return h.text.char * charLength(p.body) + h.text.line * lineCount(p.body);
    case "diff": {
      const lines = diffLines(p.diff);
      return (
        h.diff.char * charLength(lines.join("\n")) +
        h.diff.line * lines.length +
        h.diff.base
      );
    }
    case "mermaid":
      return h.mermaid;
    case "quantity":
      return h.quantity.item * p.items.length + h.quantity.base;
    case "map":
      return h.map;
    case "image":
      return p.images.length === 1
        ? h.image.single
        : h.image.row * Math.ceil(p.images.length / 2);
  }
}

export function cardScreens(c: CardContent): number {
  const px =
    c.parts.reduce((n, p) => n + partPx(p), 0) +
    CARD_HEIGHT.partGap * Math.max(0, c.parts.length - 1);
  return px / CARD_HEIGHT.screenPx;
}

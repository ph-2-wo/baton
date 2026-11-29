import { describe, expect, it } from "vitest";
import { cardScreens } from "../shared/model/card-height";
import type { Part } from "../shared/model/card";
import { CARD_HEIGHT, TEXT_LIMITS, charLength } from "../shared/model/limits";
import { setup, text } from "./helpers";

const mermaid: Part = { part: "mermaid", body: "flowchart TD\n A-->B" };

function cardOver(key: string, limit: number) {
  const parts: Part[] = [mermaid];
  while (cardScreens({ parts }) <= limit) {
    parts.push(mermaid);
  }
  return { key, parts };
}
function cardUpTo(key: string, limit: number) {
  const over = cardOver(key, limit);
  return { key, parts: over.parts.slice(1) };
}

function justOver(key: string, limit: number) {
  const build = (diagrams: number, n: number) => ({
    key,
    parts: [
      ...Array.from({ length: diagrams }, () => mermaid),
      { part: "text", body: "a".repeat(n) } satisfies Part,
    ],
  });
  let diagrams = 0;
  while (cardScreens(build(diagrams + 1, 1)) <= limit) {
    diagrams++;
  }
  let n = 1;
  while (cardScreens(build(diagrams, n)) <= limit) {
    n++;
  }
  return build(diagrams, n);
}

describe("card height limits", () => {
  it("does not warn about a card within CARD_HEIGHT.warn screens", async () => {
    const { turn, register } = setup();
    await turn();
    const r = await register("ok", {
      cards: [cardUpTo("tall", CARD_HEIGHT.warn)],
    });
    expect(r.ok).toBe(true);
    expect(r.body).not.toHaveProperty("warning");
  });

  it("registers a card over CARD_HEIGHT.warn screens with a warning naming its key and its screens", async () => {
    const { turn, register } = setup();
    await turn();
    const tall = cardOver("tall", CARD_HEIGHT.warn);
    const r = await register("tall", { cards: [text("a", "x"), tall] });
    expect(r.ok).toBe(true);
    const { tall_cards } = (
      r.body as {
        warning: { tall_cards: { key: string; screens: number }[] };
      }
    ).warning;
    expect(tall_cards.map((c) => c.key)).toEqual(["tall"]);
    const screens = tall_cards[0]?.screens ?? 0;
    expect(screens).toBeGreaterThanOrEqual(cardScreens(tall));
    expect(screens - cardScreens(tall)).toBeLessThan(0.1);
    expect(screens).toBeGreaterThan(CARD_HEIGHT.warn);
  });

  it("rejects a card over CARD_HEIGHT.max screens with 400, advice to split by topic first, the key and the screens, and records nothing", async () => {
    const { turn, register } = setup();
    await turn();
    const tall = cardOver("tall", CARD_HEIGHT.max);
    const r = await register("tall", { cards: [text("a", "x"), tall] });
    expect(r).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "cards" },
    });
    const { message } = r.body as { message: string };
    expect(message).toMatch(/^split the card by topic, one topic per card/u);
    expect(message).toContain("tall");
    const shown = Number(
      /is about (\d+(?:\.\d)?) screens tall/u.exec(message)?.[1],
    );
    expect(shown).toBeGreaterThanOrEqual(cardScreens(tall));
    expect(shown - cardScreens(tall)).toBeLessThan(0.1);
    expect((await register("next")).body).toMatchObject({ seq: 1 });
  });

  it("returns the line plus 0.1 for a card just over a line, never the line itself", async () => {
    const { turn, register } = setup();
    await turn();
    const warned = await register("w", {
      cards: [justOver("w", CARD_HEIGHT.warn)],
    });
    expect(warned.body).toMatchObject({
      warning: { tall_cards: [{ screens: CARD_HEIGHT.warn + 0.1 }] },
    });
    const rejected = await register("r", {
      cards: [justOver("r", CARD_HEIGHT.max)],
    });
    expect((rejected.body as { message: string }).message).toContain(
      `is about ${CARD_HEIGHT.max + 0.1} screens tall`,
    );
  });

  it("accepts a card within CARD_HEIGHT.max screens", async () => {
    const { turn, register } = setup();
    await turn();
    const r = await register("t", {
      cards: [cardUpTo("tall", CARD_HEIGHT.max)],
    });
    expect(r.ok).toBe(true);
  });

  it("does not warn again about a tall card sent unchanged in a replacement", async () => {
    const { turn, register } = setup();
    await turn();
    const tall = cardOver("tall", CARD_HEIGHT.warn);
    await register("a1", { cards: [tall] });
    const again = await register("a2", {
      cards: [tall, text("b", "x")],
      order: ["tall", "b"],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(again.ok).toBe(true);
    expect(again.body).not.toHaveProperty("warning");
  });

  it("warns about a tall card changed in a replacement", async () => {
    const { turn, register } = setup();
    await turn();
    await register("a1", { cards: [cardOver("tall", CARD_HEIGHT.warn)] });
    const changed = {
      key: "tall",
      parts: cardOver("tall", CARD_HEIGHT.warn).parts.map((p) => ({
        ...p,
        body: "flowchart TD\n A-->C",
      })),
    };
    const again = await register("a2", {
      cards: [changed],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(again.body).toMatchObject({
      warning: { tall_cards: [{ key: "tall" }] },
    });
  });

  it("warns and rejects for a request in the same way", async () => {
    const { turn, registerRequest } = setup();
    await turn();
    const warned = await registerRequest("w", {
      cards: [cardOver("tall", CARD_HEIGHT.warn)],
    });
    expect(warned).toMatchObject({
      ok: true,
      body: { warning: { tall_cards: [{ key: "tall" }] } },
    });
    const rejected = await registerRequest("r", {
      cards: [cardOver("tall", CARD_HEIGHT.max)],
    });
    expect(rejected).toMatchObject({
      status: 400,
      body: { field: "cards" },
    });
  });

  it("rejects a text card within TEXT_LIMITS.max characters when its many lines make it over CARD_HEIGHT.max screens", async () => {
    const { turn, register } = setup();
    await turn();
    const lines = Array.from({ length: 600 }, () => "a").join("\n");
    expect(charLength(lines)).toBeLessThanOrEqual(TEXT_LIMITS.max);
    const r = await register("t", { cards: [text("many", lines)] });
    expect(r).toMatchObject({ status: 400, body: { field: "cards" } });
    expect((r.body as { message: string }).message).toContain("many");
  });

  it("does not lower the limit of a text part: a text part of TEXT_LIMITS.max characters is still accepted when its card is within CARD_HEIGHT.max screens", async () => {
    const { turn, register } = setup();
    await turn();
    const r = await register("t", { cards: [text("a", "あ".repeat(1300))] });
    expect(r.ok).toBe(true);
  });
});

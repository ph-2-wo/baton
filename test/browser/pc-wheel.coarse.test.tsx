import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  CAROUSEL_WINDOW,
  expectCardAtStart,
  expectOnScrollSnap,
  lastCard,
  NARROW,
  open,
  resize,
  seedPcServer,
  settled,
  settledCard,
  shownCard,
} from "./pc-helpers";
import { drag, swipe } from "./touch";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(seedPcServer);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

describe("pointer: coarse の 840px 以上", () => {
  it("指で強く払うと、2枚以上進み、カードの頭で止まる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
    await swipe(shownCard(1, 1).element(), { x: -900, y: 0 });
    const stopped = await settledCard();
    expect(stopped).toBeGreaterThanOrEqual(3);
    await expectOnScrollSnap(stopped);
  });

  it("指で最後のカードを越えて払っても、最後のカードの端で止まる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await swipe(shownCard(1, 1).element(), { x: -900, y: 0 });
    await settledCard();
    await swipe(shownCard(1, lastCard() - 1).element(), { x: -900, y: 0 });
    expect(await settledCard()).toBe(lastCard());
    await expectOnScrollSnap(lastCard());
  });

  it("カードの半分に満たない幅をゆっくり引いて離すと、元のカードに戻る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await drag(shownCard(1, 1).element(), { x: -150, y: 0 });
    await settled();
    await expectCardAtStart(1);
  });
});

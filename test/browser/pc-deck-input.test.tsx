import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  CAROUSEL_WINDOW,
  expectCardAtStart,
  lastCard,
  NARROW,
  open,
  resize,
  seedPcServer,
  settledCard,
  shownCard,
} from "./pc-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(seedPcServer);

afterEach(async () => {
  queryClient.clear();
  await resize(NARROW);
});

const selected = () => getSelection()?.toString() ?? "";

describe("マウスの範囲選択", () => {
  it("文字の上でマウスを横にドラッグすると、カードは送られず、文字が選ばれる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    const text = shownCard(1, 1);
    await userEvent.dragAndDrop(text, text, {
      sourcePosition: { x: 2, y: 8 },
      targetPosition: { x: 60, y: 8 },
    });
    expect(selected()).not.toBe("");
    await expectCardAtStart(1);
  });

  it("文字を選んだ後、その選択範囲の上でも、横のホイールでカードを送れる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    const text = shownCard(1, 1);
    await userEvent.tripleClick(text);
    expect(selected()).not.toBe("");
    await userEvent.wheel(text, { delta: { x: 200 }, times: 3 });
    await expectCardAtStart(2);
  });
});

describe("トラックパッドの大きな横スワイプ", () => {
  it("pointer: fine の 840px 以上では、1回の大きな横スワイプで最後のカードまで送る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    expect(matchMedia("(pointer: fine)").matches).toBe(true);
    await userEvent.wheel(shownCard(1, 1), { delta: { x: 300 }, times: 20 });
    expect(await settledCard()).toBe(lastCard());
  });
});

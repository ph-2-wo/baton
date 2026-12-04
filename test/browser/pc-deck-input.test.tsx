import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import {
  action,
  bodyOfCard,
  card as cardSeed,
  cardsOf,
  sessionRow,
} from "./gateway-seed";
import {
  CAROUSEL_WINDOW,
  expectOnScrollSnap,
  expectCardStays,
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

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

const selected = () => getSelection()?.toString() ?? "";

const LONG = "横の送りと範囲選択を、同じ画面で両立する。".repeat(30);

function seedLongFirstCard() {
  fakeState.server = newServer({
    actions: [
      action(1, {
        cards: [
          cardSeed("action", 1, [
            { part: "text", body: bodyOfCard("action", 1, 1) },
            { part: "text", body: LONG },
          ]),
          ...cardsOf("action", 1, 6).slice(1),
        ],
      }),
    ],
    sessions: [sessionRow("s1", 1)],
  });
}

describe("マウスの範囲選択", () => {
  it("文字の上で、カードの幅いっぱいにマウスを横にドラッグしても、カードは送られず、文字が選ばれる", async () => {
    seedLongFirstCard();
    await resize(CAROUSEL_WINDOW);
    await open();
    const text = page.getByText(LONG, { exact: true });
    const width = text.element().getBoundingClientRect().width;
    await userEvent.dragAndDrop(text, text, {
      sourcePosition: { x: width - 2, y: 8 },
      targetPosition: { x: 2, y: 8 },
    });
    expect(selected()).not.toBe("");
    await expectCardStays(1);
  });

  it("文字を選んだ後、その選択範囲の上でも、横のホイールでカードを送れる", async () => {
    seedLongFirstCard();
    await resize(CAROUSEL_WINDOW);
    await open();
    const text = page.getByText(LONG, { exact: true });
    await userEvent.tripleClick(text);
    expect(selected()).not.toBe("");
    await userEvent.wheel(text, { delta: { x: 200 }, times: 3 });
    await expectOnScrollSnap(await settledCard());
  });
});

describe("トラックパッドの横スワイプ", () => {
  it("1回の大きな横スワイプで、最後のカードまで送る", async () => {
    seedPcServer();
    await resize(CAROUSEL_WINDOW);
    await open();
    expect(await settledAfterWheel(300, 20)).toBe(lastCard());
  });

  it("横スワイプで進み、カードの頭で止まる", async () => {
    seedPcServer();
    await resize(CAROUSEL_WINDOW);
    await open();
    const stopped = await settledAfterWheel(100, 4);
    expect(stopped).toBeGreaterThan(1);
    await expectOnScrollSnap(stopped);
  });
});

async function settledAfterWheel(x: number, times: number) {
  await userEvent.wheel(shownCard(1, 1), { delta: { x }, times });
  return settledCard();
}

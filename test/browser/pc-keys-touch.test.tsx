import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import { action, card as cardSeed, cardsOf, sessionRow } from "./gateway-seed";
import {
  card,
  commentPanel,
  commentTool,
  deckOf,
  inView,
  NARROW,
  open,
  rect,
  resize,
  seedPcServer,
  shownCard,
} from "./pc-helpers";
import { swipe } from "./touch";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const FITS = { width: 1200, height: 900 };

beforeEach(seedPcServer);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

const box = () => commentPanel().getByRole("textbox", { name: "コメント" });

describe("タッチの縦の送り", () => {
  it("840px 以上では、縦にスワイプしても次の行へ移らない", async () => {
    await resize({ width: 1000, height: 1000 });
    const router = await open();
    await swipe(card(1, 1), { x: 0, y: -300 });
    await expect.element(shownCard(1, 1)).toBeInViewport(inView);
    expect(router.state.location.search).toBe("?at=N1");
  });
});

describe("小さな直し", () => {
  it("コメントの欄は、Esc で閉じる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(commentPanel()).not.toBeInTheDocument();
  });

  it("コメントの入力欄の中の Esc でも、欄を閉じる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.click(box());
    await userEvent.keyboard("{Escape}");
    await expect.element(commentPanel()).not.toBeInTheDocument();
  });

  it("横にスクロールする表の中の ← → では、カードを送らない", async () => {
    const table = "| a | b |\n| - | - |\n| 1 | 2 |";
    fakeState.server = newServer({
      actions: [
        action(1, {
          cards: [
            cardSeed("action", 1, [{ part: "text", body: table }]),
            ...cardsOf("action", 1, 6).slice(1),
          ],
        }),
      ],
      sessions: [sessionRow("s1", 1)],
    });
    await resize({ width: 1000, height: 1000 });
    await open();
    const cell = page.getByRole("cell", { name: "1" }).element();
    cell.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(
      Math.abs(rect(card(1, 2)).left - rect(deckOf(1, 2)).left - 24),
    ).toBeGreaterThan(100);
  });
});

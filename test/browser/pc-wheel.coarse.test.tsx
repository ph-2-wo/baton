import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  CAROUSEL_WINDOW,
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
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

describe("pointer: coarse の 840px 以上", () => {
  it("1回の大きな横スワイプでも、最後のカードまでは送らない", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
    await userEvent.wheel(shownCard(1, 1), { delta: { x: 300 }, times: 20 });
    expect(await settledCard()).toBeLessThan(lastCard());
  });
});

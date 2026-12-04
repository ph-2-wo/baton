import { expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fakeState, newServer } from "./gateway-fake";
import { action, bodyOfCard, cardsOf, sessionRow } from "./gateway-seed";
import { openScreen } from "./screen-helpers";

export const NARROW = { width: 414, height: 896 };
export const GRID_WINDOW = { width: 1600, height: 1500 };
export const CAROUSEL_WINDOW = { width: 1000, height: 1000 };
export const LOW_WINDOW = { width: 1000, height: 700 };

export const resize = (v: { width: number; height: number }) =>
  page.viewport(v.width, v.height);

export const sidebarToggle = () =>
  page.getByRole("button", { name: "サイドバー" });
export const sidebar = () =>
  page.getByRole("complementary", { name: "サイドバー" });
export const commentPanel = () =>
  page.getByRole("complementary", { name: "コメント" });
export const commentTool = () =>
  page
    .getByRole("toolbar", { name: "操作" })
    .getByRole("button", { name: "コメント" });
export const bottomBar = () => page.getByRole("button", { name: "見る範囲" });

// 配置を測るので、カードと .deck は role でなく class で取る。
export const card = (seq: number, n: number) =>
  page
    .getByText(bodyOfCard("action", seq, n), { exact: true })
    .element()
    .closest(".card") as HTMLElement;
export const shownCard = (seq: number, n: number) =>
  page.getByText(bodyOfCard("action", seq, n), { exact: true });
export const deckOf = (seq: number, n = 1) =>
  card(seq, n).closest(".deck") as HTMLElement;

export const open = (url = "/sessions/s1?at=N1") =>
  openScreen(url, [], sidebarToggle());

export const rect = (el: Element) => el.getBoundingClientRect();
export const inView = { ratio: 0.5 };

export function seedPcServer() {
  fakeState.server = newServer({
    actions: [1, 2, 3].map((seq) =>
      action(seq, { cards: cardsOf("action", seq, 6) }),
    ),
    sessions: [sessionRow("s1", 3), sessionRow("s2", 1)],
    elsewhere: { s2: { actions: [action(7)], requests: [] } },
  });
}

export const expectCardAtStart = async (n: number) => {
  await vi.waitFor(() => {
    const start = rect(deckOf(1)).left + 24;
    expect(Math.abs(rect(card(1, n)).left - start)).toBeLessThan(2);
  });
};

export const expectCardStays = async (n: number) => {
  await expectCardAtStart(n);
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 500);
  });
  await expectCardAtStart(n);
};

const rail = () => page.getByRole("slider", { name: "カード" }).first();
const railValue = () => Number(rail().element().getAttribute("aria-valuenow"));
export const lastCard = () =>
  Number(rail().element().getAttribute("aria-valuemax"));

export async function settled() {
  let before = NaN;
  await vi.waitFor(
    () => {
      const now = rect(card(1, 1)).left;
      const still = now === before;
      before = now;
      expect(still).toBe(true);
    },
    { interval: 100, timeout: 5000 },
  );
}

export async function settledCard(): Promise<number> {
  await vi.waitFor(() => {
    expect(railValue()).toBeGreaterThan(1);
  });
  await settled();
  return railValue();
}

// 末尾の .card には本文が無く、その左端を測れないので、スライダー「カード」で同じ番号へ送り直しても、1枚目の .card の左端が動かないかで見る。
export async function expectOnScrollSnap(stopped: number) {
  const before = rect(card(1, 1)).left;
  const r = rail().element().getBoundingClientRect();
  await userEvent.click(rail(), {
    position: { x: (r.width * (stopped - 0.5)) / lastCard(), y: r.height / 2 },
  });
  expect(await settledCard()).toBe(stopped);
  expect(Math.abs(rect(card(1, 1)).left - before)).toBeLessThan(1);
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import {
  action,
  bodyOf,
  bodyOfCard,
  cardsOf,
  request,
  sessionRow,
} from "./gateway-seed";
import { openScreen } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const NARROW = { width: 414, height: 896 };
const GRID_WINDOW = { width: 1600, height: 1500 };
const CAROUSEL_WINDOW = { width: 1000, height: 1000 };
const LOW_WINDOW = { width: 1000, height: 700 };

const resize = (v: { width: number; height: number }) =>
  page.viewport(v.width, v.height);

const sidebarToggle = () => page.getByRole("button", { name: "サイドバー" });
const sidebar = () => page.getByRole("complementary", { name: "サイドバー" });
const commentPanel = () =>
  page.getByRole("complementary", { name: "コメント" });
const commentTool = () =>
  page
    .getByRole("toolbar", { name: "操作" })
    .getByRole("button", { name: "コメント" });
const bottomBar = () => page.getByRole("button", { name: "見る範囲" });

// 配置を測るので、カードと .deck は role でなく class で取る。
const card = (seq: number, n: number) =>
  page
    .getByText(bodyOfCard("action", seq, n), { exact: true })
    .element()
    .closest(".card") as HTMLElement;
const shownCard = (seq: number, n: number) =>
  page.getByText(bodyOfCard("action", seq, n), { exact: true });
const deckOf = (seq: number) => card(seq, 1).closest(".deck") as HTMLElement;

const open = (url = "/sessions/s1?at=N1") =>
  openScreen(url, [], sidebarToggle());

beforeEach(() => {
  fakeState.server = newServer({
    actions: [1, 2, 3].map((seq) =>
      action(seq, { cards: cardsOf("action", seq, 6) }),
    ),
    sessions: [sessionRow("s1", 3), sessionRow("s2", 1)],
    elsewhere: { s2: { actions: [action(7)], requests: [] } },
  });
});

afterEach(async () => {
  queryClient.clear();
  await resize(NARROW);
});

it("既定の viewport は、840px 未満の幅", () => {
  expect(window.innerWidth).toBeLessThan(840);
});

describe("840px 以上の骨組み", () => {
  it("下のバーが無く、左端の列にサイドバーの開閉と、お願いと決めることの切り替えが出る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await expect.element(bottomBar()).not.toBeInTheDocument();
    await expect.element(sidebarToggle()).toBeVisible();
    await expect
      .element(page.getByRole("tab", { name: "お願い" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("tab", { name: "決めること" }))
      .toBeVisible();
  });

  it("サイドバーは、1200px 以上で開いて始まる", async () => {
    await resize({ width: 1200, height: 900 });
    await open();
    await expect.element(sidebar()).toBeVisible();
  });

  it("サイドバーは、1200px 未満で閉じて始まり、開閉のボタンで開閉する", async () => {
    await resize({ width: 1199, height: 900 });
    await open();
    await expect.element(sidebar()).not.toBeInTheDocument();
    await userEvent.click(sidebarToggle());
    await expect.element(sidebar()).toBeVisible();
    await userEvent.click(sidebarToggle());
    await expect.element(sidebar()).not.toBeInTheDocument();
  });

  it("サイドバーの行の一覧の行を1回押すと、その行へ移り、URL に残す", async () => {
    await resize({ width: 1200, height: 900 });
    const router = await open();
    await userEvent.click(sidebar().getByRole("button", { name: /^N3/u }));
    await expect.element(shownCard(3, 1)).toBeInViewport({ ratio: 0.5 });
    expect(router.state.location.search).toBe("?at=N3");
  });

  it("サイドバーのセッションの一覧のセッションを1回押すと、そのセッションへ移り、サイドバーは開いたまま", async () => {
    await resize({ width: 1200, height: 900 });
    const router = await open();
    await userEvent.click(sidebar().getByRole("link", { name: /s2/u }));
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/sessions/s2");
    });
    await expect
      .element(page.getByText(bodyOf("action", 7), { exact: true }))
      .toBeInViewport({ ratio: 0.5 });
    await expect.element(sidebar()).toBeVisible();
  });
});

describe("サイドバーの中", () => {
  it("セッションが多いとき、一覧の中でスクロールし、今のセッションが見える位置に寄る", async () => {
    const others = Array.from({ length: 40 }, (_, k) =>
      sessionRow(`x${String(k).padStart(2, "0")}`, 0),
    );
    fakeState.server.sessions = [...others, sessionRow("s1", 3)];
    await resize({ width: 1200, height: 900 });
    await open();
    const current = sidebar().getByRole("link", { name: /s1/u });
    await expect.element(current).toBeInViewport({ ratio: 1 });
    const list = current.element().closest(".list");
    expect(list?.scrollTop).toBeGreaterThan(0);
    const l = list?.getBoundingClientRect();
    const c = current.element().getBoundingClientRect();
    expect(c.top).toBeGreaterThanOrEqual(l?.top ?? Infinity);
    expect(c.bottom).toBeLessThanOrEqual(l?.bottom ?? -Infinity);
  });

  it("開いた状態は、セッションを移っても保つ", async () => {
    await resize({ width: 1199, height: 900 });
    await open();
    await userEvent.click(sidebarToggle());
    await userEvent.click(sidebar().getByRole("link", { name: /s2/u }));
    await expect
      .element(page.getByText(bodyOf("action", 7), { exact: true }))
      .toBeInViewport({ ratio: 0.5 });
    await expect.element(sidebar()).toBeVisible();
  });
});

describe("コメントの欄", () => {
  it("開いたときだけ右の欄に出て、段を押し縮め、閉じると戻る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await expect.element(commentPanel()).not.toBeInTheDocument();
    const before = deckOf(1).getBoundingClientRect().width;
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    expect(deckOf(1).getBoundingClientRect().width).toBeLessThan(before);
    await userEvent.click(
      commentPanel().getByRole("button", { name: "閉じる" }),
    );
    await expect.element(commentPanel()).not.toBeInTheDocument();
    expect(deckOf(1).getBoundingClientRect().width).toBe(before);
  });
});

describe("問いの文字", () => {
  it("840px 以上では、840px 未満より大きく濃い", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    const q = () => getComputedStyle(page.getByText("Q1?").element());
    const wide = { size: Number.parseFloat(q().fontSize), color: q().color };
    await resize(NARROW);
    await expect.element(bottomBar()).toBeEnabled();
    expect(wide.size).toBeGreaterThan(Number.parseFloat(q().fontSize));
    expect(wide.color).not.toBe(q().color);
  });
});

const rect = (el: Element) => el.getBoundingClientRect();
const inView = { ratio: 0.5 };

describe("段の形", () => {
  it("使える高さが 930px 以上のとき、Grid になり、カードは 520×620 で幅で折り返し、段を縦にスクロールする", async () => {
    await resize(GRID_WINDOW);
    await open();
    await expect.element(shownCard(1, 1)).toBeVisible();
    const [c1, c2, c3] = [card(1, 1), card(1, 2), card(1, 3)].map(rect);
    expect([c1?.width, c1?.height]).toEqual([520, 620]);
    expect(c2?.top).toBe(c1?.top);
    expect(c3?.top).toBeGreaterThan(c1?.bottom ?? Infinity);
    const deck = deckOf(1);
    expect(getComputedStyle(deck).overflowY).toBe("auto");
    expect(deck.scrollHeight).toBeGreaterThan(deck.clientHeight);
  });

  it("Grid の段は、カードの上の縦のホイールで縦にスクロールし、次の行へは移らない", async () => {
    await resize(GRID_WINDOW);
    const router = await open();
    await userEvent.wheel(shownCard(1, 1), { delta: { y: 300 } });
    await vi.waitFor(() => {
      expect(deckOf(1).scrollTop).toBeGreaterThan(0);
    });
    await expect.element(shownCard(2, 1)).not.toBeInViewport();
    expect(router.state.location.search).toBe("?at=N1");
  });

  it("使える高さが 930px に足りないとき、1段の横送りで、カードの高さは使える高さと 620px の小さい方になる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await expect.element(shownCard(1, 1)).toBeVisible();
    expect(rect(card(1, 2)).top).toBe(rect(card(1, 1)).top);
    expect(rect(card(1, 1)).height).toBe(620);
    await resize(LOW_WINDOW);
    await expect
      .element(page.getByText(bodyOfCard("action", 1, 1), { exact: true }))
      .toBeVisible();
    const deck = deckOf(1);
    const usable =
      deck.clientHeight -
      Number.parseFloat(getComputedStyle(deck).paddingTop) -
      Number.parseFloat(getComputedStyle(deck).paddingBottom);
    expect(usable).toBeLessThan(620);
    await vi.waitFor(() => {
      expect(rect(card(1, 1)).height).toBeCloseTo(usable, 0);
    });
  });

  it("カードの大きさは、窓の大きさに合わせて変えない", async () => {
    await resize(GRID_WINDOW);
    await open();
    await expect.element(shownCard(1, 1)).toBeVisible();
    await resize({ width: 1900, height: 1700 });
    await vi.waitFor(() => {
      expect(rect(card(1, 1)).height).toBe(620);
    });
    expect(rect(card(1, 1)).width).toBe(520);
  });

  it("最初に隠れていたお願いのタブへ切り替えても、Grid になる", async () => {
    fakeState.server.requests = [
      request(5, { cards: cardsOf("request", 5, 6) }),
    ];
    await resize(GRID_WINDOW);
    await open();
    await userEvent.click(page.getByRole("tab", { name: "お願い" }));
    const first = page.getByText(bodyOfCard("request", 5, 1), { exact: true });
    await expect.element(first).toBeVisible();
    const cardOf = (n: number) =>
      page
        .getByText(bodyOfCard("request", 5, n), { exact: true })
        .element()
        .closest(".card") as HTMLElement;
    await vi.waitFor(() => {
      expect(rect(cardOf(1)).height).toBe(620);
      expect(rect(cardOf(2)).top).toBe(rect(cardOf(1)).top);
      expect(rect(cardOf(3)).top).toBeGreaterThan(rect(cardOf(1)).top);
    });
  });

  it("コメントの欄を開いても、Grid は Grid のまま、列が減るだけ", async () => {
    await resize(GRID_WINDOW);
    await open();
    await expect.element(shownCard(1, 1)).toBeVisible();
    expect(rect(card(1, 2)).top).toBe(rect(card(1, 1)).top);
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    await vi.waitFor(() => {
      expect(rect(card(1, 2)).top).toBeGreaterThan(rect(card(1, 1)).top);
    });
    expect([rect(card(1, 1)).width, rect(card(1, 1)).height]).toEqual([
      520, 620,
    ]);
  });

  it("コメントの欄を開いても、横送りは横送りのまま", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    expect(rect(card(1, 2)).top).toBe(rect(card(1, 1)).top);
    expect(rect(card(1, 1)).height).toBe(620);
  });

  it("サイドバーを開閉しても、Grid は Grid のまま", async () => {
    await resize({ width: 1199, height: 1500 });
    await open();
    await expect.element(shownCard(1, 1)).toBeVisible();
    await userEvent.click(sidebarToggle());
    await expect.element(sidebar()).toBeVisible();
    expect(rect(card(1, 1)).height).toBe(620);
    expect(rect(card(1, 3)).top).toBeGreaterThan(rect(card(1, 1)).top);
  });
});

const expectCardAtStart = async (n: number) => {
  await vi.waitFor(() => {
    const start = rect(deckOf(1)).left + 24;
    expect(Math.abs(rect(card(1, n)).left - start)).toBeLessThan(2);
  });
};

describe("送りと移動", () => {
  it("縦のホイールで次のネクストアクションへ移らない", async () => {
    await resize(CAROUSEL_WINDOW);
    const router = await open();
    await userEvent.wheel(shownCard(1, 1), { delta: { y: 200 }, times: 4 });
    await expect.element(shownCard(1, 1)).toBeInViewport(inView);
    await expect.element(shownCard(2, 1)).not.toBeInViewport();
    expect(router.state.location.search).toBe("?at=N1");
  });

  it("横のホイールで、カードを1枚ずつ送る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await userEvent.wheel(shownCard(1, 1), { delta: { x: 200 }, times: 3 });
    await expectCardAtStart(2);
  });

  it("→ と ← のキーで、カードを1枚ずつ送る", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await userEvent.keyboard("{ArrowRight}");
    await expectCardAtStart(2);
    await userEvent.keyboard("{ArrowRight}");
    await expectCardAtStart(3);
    await userEvent.keyboard("{ArrowLeft}");
    await expectCardAtStart(2);
  });

  it("コメントの入力欄の中の ← → では、カードを送らない", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await userEvent.click(commentTool());
    const box = commentPanel().getByRole("textbox", { name: "コメント" });
    await userEvent.fill(box, "あいう");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expectCardAtStart(1);
  });

  it("カードの送りの位置を示す点が、次のカードを指す", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(page.getByRole("slider", { name: "カード" }).first())
      .toHaveAttribute("aria-valuenow", "2");
  });

  it("縦のホイールしか無いマウスでも、カードをドラッグして送れる", async () => {
    await resize(CAROUSEL_WINDOW);
    await open();
    const from = rect(card(1, 1));
    const first = page.elementLocator(card(1, 1));
    await userEvent.dragAndDrop(first, first, {
      sourcePosition: { x: from.width - 40, y: 100 },
      targetPosition: { x: 20, y: 100 },
    });
    await expectCardAtStart(2);
  });
});

describe("840px をまたぐ", () => {
  it("840px 未満では、下のバーがあってサイドバーが無く、840px 以上との間で、開いている行と URL を保つ", async () => {
    await resize(CAROUSEL_WINDOW);
    const router = await open("/sessions/s1?at=N2");
    await expect.element(shownCard(2, 1)).toBeInViewport(inView);

    await resize(NARROW);
    await expect.element(bottomBar()).toBeEnabled();
    await expect.element(sidebarToggle()).not.toBeInTheDocument();
    await expect.element(shownCard(2, 1)).toBeInViewport(inView);
    await expect.element(shownCard(1, 1)).not.toBeInViewport();
    expect(router.state.location.search).toBe("?at=N2");

    await resize(CAROUSEL_WINDOW);
    await expect.element(sidebarToggle()).toBeEnabled();
    await expect.element(bottomBar()).not.toBeInTheDocument();
    await expect.element(shownCard(2, 1)).toBeInViewport(inView);
    expect(router.state.location.search).toBe("?at=N2");
  });

  it("840px 未満では、縦のホイールで次の行へ送る", async () => {
    const router = await openScreen("/sessions/s1?at=N1");
    await userEvent.wheel(shownCard(1, 1), { delta: { y: 100 } });
    await expect.element(shownCard(2, 1)).toBeInViewport(inView);
    expect(router.state.location.search).toBe("?at=N2");
  });

  it("840px 未満では、← → のキーでカードを送らない", async () => {
    await openScreen("/sessions/s1?at=N1");
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(page.getByRole("slider", { name: "カード" }).first())
      .toHaveAttribute("aria-valuenow", "1");
  });
});

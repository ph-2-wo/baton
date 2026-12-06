// rail() の slider は touch events でなく pointer events で受けるので、userEvent の mouse の操作で確かめる。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import { action, bodyOfCard, card, cardsOf } from "./gateway-seed";
import {
  oddOne,
  expectOnRow,
  openLane,
  pressOnRail,
  prog,
  rail,
  rowBody,
  threeRows,
} from "./lane-helpers";
import { centerOf, finger, swipe } from "./touch";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const swallowRelease = (e: Event) => {
  e.stopImmediatePropagation();
};

beforeEach(() => {
  fakeState.server = threeRows();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  document.removeEventListener("pointerup", swallowRelease, { capture: true });
});

// body の先頭を bodyOfCard("action", 2, 1) にするのは、rowBody(2) で探せるようにするため。
const withLongBody = () => {
  const body = [
    bodyOfCard("action", 2, 1),
    ...Array.from({ length: 60 }, (_, i) => `長い本文の段落 ${String(i + 1)}`),
  ].join("\n\n");
  fakeState.server = newServer({
    actions: threeRows().actions.map((a) =>
      a.seq === 2
        ? { ...a, cards: [card("action", 2, [{ part: "text", body }])] }
        : a,
    ),
  });
};
const bodyOfLong = () => {
  const cb = rowBody(2).element().closest<HTMLElement>(".cb");
  if (cb === null) {
    throw new Error("本文が無い");
  }
  return cb;
};
const scrollToBottom = (cb: HTMLElement) => {
  cb.scrollTop = cb.scrollHeight;
};

describe("指で縦に送る", () => {
  it("上へ大きく引くと次の行へ、下へ大きく引くと前の行へ送る", async () => {
    await openLane({ start: 1 });
    await swipe(rowBody(2).element(), { x: 0, y: -120 });
    await expectOnRow(3);
    await swipe(rowBody(3).element(), { x: 0, y: 120 });
    await expectOnRow(2);
  });

  it("引いた距離が足りないとき、横の動きが縦より大きいときは送らない", async () => {
    await openLane({ start: 1 });
    await swipe(rowBody(2).element(), { x: 0, y: -40 });
    await swipe(rowBody(2).element(), { x: 120, y: -120 });
    // 送っていなければ、ここで rail の下向きのキーが 2 行目から 3 行目へ着く。
    await pressOnRail("{ArrowDown}");
    await expectOnRow(3);
  });

  it.each([
    { name: "下の段の棒", target: () => prog(1).element() },
    { name: "左端の rail", target: () => rail().element() },
  ])("$name の上で置いた指は、縦に引いても送らない", async ({ target }) => {
    await openLane({ start: 1 });
    await swipe(target(), { x: 0, y: 120 });
    // ArrowDown の後に expectOnRow(3) を見るのは、swipe で 1 行目へ移っていれば、ArrowDown で 2 行目に着いて落ちるため。
    await pressOnRail("{ArrowDown}");
    await expectOnRow(3);
  });

  it("指が取り消された（touchcancel）後に touchend が来ても、送らない", async () => {
    await openLane({ start: 1 });
    const target = rowBody(2).element();
    const c = centerOf(target);
    const f = finger(target);
    await f.down(c);
    await f.move({ x: c.x, y: c.y + 120 });
    await f.cancel();
    await f.up();
    await pressOnRail("{ArrowDown}");
    await expectOnRow(3);
  });
});

describe("スクロールする本文の上の指", () => {
  beforeEach(() => {
    withLongBody();
  });

  it("本文の上端で置いた指が、次の行へ向けて引いても、本文が端に無いので送らない", async () => {
    await openLane({ start: 1 });
    await swipe(bodyOfLong(), { x: 0, y: -200 });
    // swipe で次の行へ移っていなければ、ArrowUp で 2 行目から 1 行目へ移る。
    await pressOnRail("{ArrowUp}");
    await expectOnRow(1);
  });

  it("本文を下端までスクロールして置いた指が、次の行へ向けて引くと、次の行へ送る", async () => {
    await openLane({ start: 1 });
    const cb = bodyOfLong();
    scrollToBottom(cb);
    await swipe(cb, { x: 0, y: -100 });
    await expectOnRow(3);
  });

  it("本文をスクロールしてきた指が、下端に着いたまま引き続けても、次の行へ送らない", async () => {
    await openLane({ start: 1 });
    const cb = bodyOfLong();
    const c = centerOf(cb);
    const f = finger(cb);
    await f.down(c);
    scrollToBottom(cb);
    await f.move({ x: c.x, y: c.y - 400 });
    await f.up();
    await pressOnRail("{ArrowUp}");
    await expectOnRow(1);
  });
});

describe("ホイールで縦に送る", () => {
  it("下へ回すと次の行へ、上へ回すと前の行へ送る", async () => {
    await openLane({ start: 1 });
    await userEvent.wheel(rowBody(2), { delta: { y: 100 } });
    await expectOnRow(3);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // Date を進めるのは、wheelListener の lock を解くため。
      vi.advanceTimersByTime(800);
      await userEvent.wheel(rowBody(3), { delta: { y: -100 } });
      await expectOnRow(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("1回では足りない量は溜めて、足りたときに送る", async () => {
    await openLane();
    await userEvent.wheel(rowBody(1), { delta: { y: 50 }, times: 2 });
    await expectOnRow(2);
  });

  it("送った直後は回しても送らず、待ちが過ぎると送る", async () => {
    await openLane();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await userEvent.wheel(rowBody(1), { delta: { y: 100 } });
      await expectOnRow(2);
      await userEvent.wheel(rowBody(2), { delta: { y: 100 } });
      // 待ちの間に回した分が送っていれば、ここで 3 行目に着いている。
      await expectOnRow(2);
      vi.advanceTimersByTime(800);
      await userEvent.wheel(rowBody(2), { delta: { y: 100 } });
      await expectOnRow(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("縦より横の動きが大きいホイールでは送らない", async () => {
    await openLane({ start: 1 });
    await userEvent.wheel(rowBody(2), { delta: { x: 200, y: 20 } });
    await pressOnRail("{ArrowUp}");
    await expectOnRow(1);
  });

  describe("スクロールする本文の上", () => {
    beforeEach(() => {
      withLongBody();
    });

    it("本文が下端に無いとき、下へ回しても送らない", async () => {
      await openLane({ start: 1 });
      await userEvent.wheel(bodyOfLong(), { delta: { y: 200 } });
      await pressOnRail("{ArrowUp}");
      await expectOnRow(1);
    });

    it("本文が上端にあるとき、上へ回すと前の行へ送る", async () => {
      await openLane({ start: 1 });
      await userEvent.wheel(bodyOfLong(), { delta: { y: -100 } });
      await expectOnRow(1);
    });

    it("端で溜めた量は、本文が端に無いときに回すと捨て、足りない量では送らない", async () => {
      await openLane({ start: 1 });
      const cb = bodyOfLong();
      scrollToBottom(cb);
      await userEvent.wheel(cb, { delta: { y: 50 } });
      cb.scrollTop = 0;
      await userEvent.wheel(cb, { delta: { y: 50 } });
      scrollToBottom(cb);
      await userEvent.wheel(cb, { delta: { y: 50 } });
      // 溜めた量が捨てられていなければ、端で回した分の合計が足りて、3 行目へ送っている。
      await pressOnRail("{ArrowUp}");
      await expectOnRow(1);
    });
  });
});

describe("「↓ 番号」のボタンと、列が隠れるとき", () => {
  it("下の段の右の「↓ 番号」を押すと、次の行へ送る", async () => {
    await openLane();
    await userEvent.click(page.getByRole("button", { name: "次の行 N2" }));
    await expectOnRow(2);
  });

  it("隠れたまま作った列は、見せると今いる行を見せる", async () => {
    await openLane({ start: 2, hiddenAtFirst: true });
    await userEvent.click(page.getByRole("button", { name: "列を見せる" }));
    await expectOnRow(3);
  });

  it("行を送った後に隠して、見せると、その行のまま", async () => {
    await openLane();
    await pressOnRail("{End}");
    await expectOnRow(3);
    await userEvent.click(page.getByRole("button", { name: "列を隠す" }));
    await expect.element(rowBody(3)).not.toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "列を見せる" }));
    await expectOnRow(3);
  });
});

const slots = () => [...rail().element().children];
// k は 0 から数える。
// slot が座標でなく Locator を返すのは、rail の子要素の高さが Lane を測った後に変わるので、userEvent に押す時点の要素の位置から決めさせるため。
const slot = (k: number) => {
  const s = slots()[k];
  if (s === undefined) {
    throw new Error(`rail に ${String(k + 1)} 行目が無い`);
  }
  return page.elementLocator(s);
};
const expectListIsOpen = async (open: boolean) => {
  const number = rail().getByText("N1", { exact: true });
  if (open) {
    await expect.element(number).toBeVisible();
  } else {
    await expect.element(number).not.toBeVisible();
  }
};

// pointerup を capture の listener で止めるのは、pointer を置いたままの画面を expect.element で見るため。
const holdRail = async (k: number) => {
  document.addEventListener("pointerup", swallowRelease, {
    capture: true,
    once: true,
  });
  await userEvent.click(slot(k));
};
describe("左端の rail", () => {
  it("今いる行の線だけが、ほかの行と違う色で、長い", async () => {
    await openLane({ start: 1 });
    const em = (s: Element) => getComputedStyle(s.querySelector("em") ?? s);
    await expect
      .poll(() => oddOne(slots().map((s) => em(s).backgroundColor)))
      .toBe(1);
    await expect
      .poll(
        () =>
          Number.parseFloat(em(slots()[1] ?? rail().element()).width) -
          Number.parseFloat(em(slots()[0] ?? rail().element()).width),
      )
      .toBeGreaterThan(0);
  });

  it("指を置くと、行の番号とタイトルの一覧に伸び、指の下の行の背景がほかの行と違う。指を動かすと、その行へ移る", async () => {
    await openLane({ start: 1 });
    await expectListIsOpen(false);
    await holdRail(2);
    await expectListIsOpen(true);
    await expect
      .element(rail().getByText("Action 3", { exact: true }))
      .toBeVisible();
    await expect
      .poll(() =>
        oddOne(slots().map((s) => getComputedStyle(s).backgroundColor)),
      )
      .toBe(2);
    await userEvent.hover(slot(0));
    await expect
      .poll(() =>
        oddOne(slots().map((s) => getComputedStyle(s).backgroundColor)),
      )
      .toBe(0);
  });

  it("上下になぞって離すと、指の下の行へ送り、一覧は閉じる", async () => {
    await openLane({ start: 1 });
    await userEvent.dragAndDrop(slot(0), slot(2));
    await expectOnRow(3);
    await expectListIsOpen(false);
  });

  it("一覧の外で離すと、送らず、一覧は閉じる", async () => {
    await openLane({ start: 1 });
    const lane = page.getByRole("tabpanel");
    const { width } = lane.element().getBoundingClientRect();
    await userEvent.dragAndDrop(slot(0), lane, {
      targetPosition: { x: width - 10, y: 100 },
    });
    await expectListIsOpen(false);
    await expectOnRow(2);
  });

  it("指が取り消されたとき、送らず、一覧は閉じる", async () => {
    await openLane({ start: 1 });
    await holdRail(0);
    await expectListIsOpen(true);
    rail()
      .element()
      .dispatchEvent(
        new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }),
      );
    await expectListIsOpen(false);
    await expectOnRow(2);
  });

  it("左以外のボタンで押しても、反応しない", async () => {
    await openLane({ start: 1 });
    await userEvent.click(slot(0), { button: "right" });
    await expectListIsOpen(false);
    // 1 行目へ送っていなければ、ここで下向きのキーが 2 行目から 3 行目へ着く。
    await pressOnRail("{ArrowDown}");
    await expectOnRow(3);
  });

  it("指を置いたまま rail が無くなっても、戻ったとき一覧は開いたままにならない", async () => {
    await openLane();
    await holdRail(1);
    await expectListIsOpen(true);
    await userEvent.click(page.getByRole("button", { name: "行を1つにする" }));
    await userEvent.click(page.getByRole("button", { name: "行を戻す" }));
    await expectListIsOpen(false);
  });

  it("矢印キーの下で次の行、上で前の行へ送り、Home で最初、End で最後の行へ送る。端では止まる", async () => {
    await openLane();
    await pressOnRail("{ArrowUp}");
    await expectOnRow(1);
    await pressOnRail("{ArrowDown}");
    await expectOnRow(2);
    await pressOnRail("{End}");
    await expectOnRow(3);
    await pressOnRail("{ArrowDown}");
    await expectOnRow(3);
    await pressOnRail("{ArrowUp}");
    await expectOnRow(2);
    await pressOnRail("{Home}");
    await expectOnRow(1);
  });

  it("行が多いときは、rail の1行を 24px より詰めず、rail を lane の高さで切る", async () => {
    fakeState.server = newServer({
      actions: Array.from({ length: 30 }, (_, i) =>
        action(i + 1, { cards: cardsOf("action", i + 1, 1) }),
      ),
    });
    await openLane();
    const laneHeight = page.getByRole("tabpanel").element().clientHeight;
    await expect
      .poll(() => slots()[0]?.getBoundingClientRect().height)
      .toBe(24);
    await expect
      .poll(() => rail().element().getBoundingClientRect().height)
      .toBe(Math.min(24 * 30, laneHeight));
  });

  it("rail に入りきらないときは、指を置いたまま下の端に寄せると送られ、最後の行へ届く", async () => {
    fakeState.server = newServer({
      actions: Array.from({ length: 60 }, (_, i) =>
        action(i + 1, { cards: cardsOf("action", i + 1, 1) }),
      ),
    });
    await openLane();
    const { height } = rail().element().getBoundingClientRect();
    document.addEventListener("pointerup", swallowRelease, {
      capture: true,
      once: true,
    });
    await userEvent.click(rail(), { position: { x: 10, y: height - 2 } });
    await expect
      .poll(
        () => oddOne(slots().map((s) => getComputedStyle(s).backgroundColor)),
        { timeout: 5000 },
      )
      .toBe(59);
    rail()
      .element()
      .dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }),
      );
    await expectOnRow(60);
  });

  it("指が rail の下の外に出ても、自動スクロールは止まらず、最後の行へ届く", async () => {
    fakeState.server = newServer({
      actions: Array.from({ length: 60 }, (_, i) =>
        action(i + 1, { cards: cardsOf("action", i + 1, 1) }),
      ),
    });
    await openLane();
    const box = rail().element().getBoundingClientRect();
    document.addEventListener("pointerup", swallowRelease, {
      capture: true,
      once: true,
    });
    await userEvent.click(rail(), { position: { x: 10, y: box.height - 2 } });
    rail()
      .element()
      .dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 1,
          clientX: box.left + 10,
          clientY: box.bottom + 40,
        }),
      );
    await expect
      .poll(
        () => oddOne(slots().map((s) => getComputedStyle(s).backgroundColor)),
        { timeout: 5000 },
      )
      .toBe(59);
    rail()
      .element()
      .dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }),
      );
    await expectOnRow(60);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { HOLD_MS } from "../../apps/ui/client/src/deckGuard";
import { fakeState, newServer } from "./gateway-fake";
import { action, card, cardsOf } from "./gateway-seed";
import {
  deckIsReady,
  expectOnCard,
  expectOnRow,
  openLane,
  pressOnProg,
  pressOnRail,
  prog,
  rowBody,
  threeRows,
} from "./lane-helpers";
import { centerOf, drag, finger, swipe } from "./touch";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(() => {
  fakeState.server = threeRows();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const withFirstRow = (fields: Parameters<typeof action>[1]) => {
  fakeState.server = newServer({
    actions: [action(1, fields), ...threeRows().actions.slice(1)],
  });
};

const stopAt = (k: number, n = 4) => {
  const r = prog(0).element().getBoundingClientRect();
  return { x: (r.width * (k + 0.5)) / n, y: r.height / 2 };
};
async function settledLeft(n: number) {
  let before = NaN;
  await vi.waitFor(
    () => {
      const now = rowBody(1, n).element().getBoundingClientRect().left;
      const still = now === before;
      before = now;
      expect(still).toBe(true);
    },
    { interval: 100, timeout: 5000 },
  );
  return before;
}
const bars = () => [...prog(0).element().children];
const answerButton = () => page.getByRole("button", { name: "A1 を進める" });

describe("指で横に送る", () => {
  it("左へ引くと次のカードへ、右へ引くと前のカードへ送る", async () => {
    await openLane();
    await drag(rowBody(1, 1).element(), { x: -300, y: 0 });
    await expectOnCard(0, 2);
    await drag(rowBody(1, 2).element(), { x: 300, y: 0 });
    await expectOnCard(0, 1);
  });

  it("強く払うと2枚以上進み、カードの頭で止まる", async () => {
    await openLane();
    await swipe(rowBody(1, 1).element(), { x: -900, y: 0 });
    const left = await settledLeft(3);
    const stopped = Number(prog(0).element().getAttribute("aria-valuenow"));
    expect(stopped).toBeGreaterThanOrEqual(3);
    await userEvent.click(prog(0), { position: stopAt(stopped - 1) });
    expect(Math.abs((await settledLeft(3)) - left)).toBeLessThan(1);
  });

  it("縦に送って戻っても、横に送った位置はその行のまま残る", async () => {
    await openLane();
    await userEvent.click(prog(0), { position: stopAt(2) });
    await expectOnCard(0, 3);
    await pressOnRail("{ArrowDown}");
    await expectOnRow(2);
    await pressOnRail("{ArrowUp}");
    await expectOnRow(1, 3);
    await expectOnCard(0, 3);
  });

  it("列が隠れて、また見えたとき、横に送った位置はそのまま", async () => {
    await openLane();
    await userEvent.click(prog(0), { position: stopAt(2) });
    await expectOnCard(0, 3);
    await userEvent.click(page.getByRole("button", { name: "列を隠す" }));
    await expect.element(rowBody(1, 3)).not.toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "列を見せる" }));
    await expectOnCard(0, 3);
  });
});

describe("下の段の棒", () => {
  it("押すと、その位置のカード（いちばん後ろは答えのカード）へ送る", async () => {
    await openLane();
    await userEvent.click(prog(0), { position: stopAt(2) });
    await expectOnCard(0, 3);
    await userEvent.click(prog(0), { position: stopAt(3) });
    await expectOnCard(0, 4);
    await expect.element(answerButton()).toBeInViewport({ ratio: 0.5 });
  });

  it("指を置いたまま左右になぞると、指の下の位置へ移る", async () => {
    await openLane();
    await userEvent.dragAndDrop(prog(0), prog(0), {
      sourcePosition: stopAt(0),
      targetPosition: stopAt(2),
    });
    await expectOnCard(0, 3);
  });

  it("棒の外へなぞり出しても、指を追って移る（端の位置まで）", async () => {
    await openLane();
    await userEvent.dragAndDrop(
      prog(0),
      page.getByRole("button", { name: "次の行 N2" }),
      { sourcePosition: stopAt(0) },
    );
    await expectOnCard(0, 4);
  });

  it("指が取り消された（pointercancel）後は、指を動かしても移らない", async () => {
    await openLane();
    // pointerup を capture の listener で止めるのは、pointer を置いたままの状態で pointercancel を出すため。
    const swallow = (e: Event) => {
      e.stopImmediatePropagation();
    };
    document.addEventListener("pointerup", swallow, {
      capture: true,
      once: true,
    });
    await userEvent.click(prog(0), { position: stopAt(0) });
    prog(0)
      .element()
      .dispatchEvent(
        new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }),
      );
    await userEvent.hover(prog(0), { position: stopAt(2) });
    // 3 枚目へ移っていなければ、ここで右向きのキーが 1 枚目から 2 枚目へ着く。
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
  });

  it("左以外のボタンで押しても、反応しない", async () => {
    await openLane();
    await userEvent.click(prog(0), { button: "right", position: stopAt(2) });
    // 3 枚目へ送っていなければ、ここで右向きのキーが 1 枚目から 2 枚目へ着く。
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
  });

  it("矢印キーの右で次、左で前の位置へ、Home で最初、End で最後の位置へ送る。端では止まる", async () => {
    await openLane();
    await pressOnProg(0, "{ArrowLeft}");
    await expectOnCard(0, 1);
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
    await pressOnProg(0, "{End}");
    await expectOnCard(0, 4);
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 4);
    await pressOnProg(0, "{ArrowLeft}");
    await expectOnCard(0, 3);
    await pressOnProg(0, "{Home}");
    await expectOnCard(0, 1);
  });

  it("今いる位置までの棒がほかの棒と違う色で塗られ、今いる棒がほかより太い", async () => {
    await openLane();
    await userEvent.click(prog(0), { position: stopAt(1) });
    await expectOnCard(0, 2);
    const filled = () => {
      const [first] = bars().map((b) => getComputedStyle(b).backgroundColor);
      return bars().map((b) => getComputedStyle(b).backgroundColor === first);
    };
    await expect.poll(filled).toEqual([true, true, false, false]);
    const height = (b: Element | undefined) =>
      Number.parseFloat(getComputedStyle(b ?? prog(0).element()).height);
    await expect
      .poll(() => height(bars()[1]) - height(bars()[0]))
      .toBeGreaterThan(0);
    await expect
      .poll(() => height(bars()[1]) - height(bars()[2]))
      .toBeGreaterThan(0);
  });

  it("変わったカードの棒の上にだけ点が付き、束は変わったカードで開く", async () => {
    const cards = cardsOf("action", 1, 3);
    withFirstRow({ cards, changed_since_seen: [cards[1]?.card_id ?? 0] });
    await openLane({}, rowBody(1, 2));
    await expectOnCard(0, 2);
    const dot = (b: Element) =>
      getComputedStyle(b, "::after").content !== "none";
    await expect
      .poll(() => bars().map(dot))
      .toEqual([false, true, false, false]);
  });
});

const table = (columns: number) => {
  const cells = (fill: (i: number) => string) =>
    `| ${Array.from({ length: columns }, (_, i) => fill(i)).join(" | ")} |`;
  return [
    cells((i) => `とても長い見出しの文字 ${String(i + 1)}`),
    cells(() => "---"),
    cells((i) => `セル ${String(i + 1)}`),
  ].join("\n");
};
const withTableCard = (columns: number) => {
  const [, ...rest] = cardsOf("action", 1, 3);
  withFirstRow({
    cards: [
      {
        ...card("action", 1, [{ part: "text", body: table(columns) }]),
        key: "t",
        card_id: 9001,
      },
      ...rest,
    ],
  });
};

describe("表の上の指", () => {
  it("カードの幅に収まらない表の上で置いた指は、横に引いても送らない", async () => {
    withTableCard(8);
    await openLane({}, page.getByRole("cell", { name: "セル 1" }));
    const cell = page.getByRole("cell", { name: "セル 1" }).element();
    await swipe(cell, { x: -200, y: 0 });
    // 次のカードへ送っていなければ、ここで右向きのキーが 1 枚目から 2 枚目へ着く。
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
  });

  it("カードの幅に収まる表の上で置いた指は、横に引くと送る", async () => {
    withTableCard(2);
    await openLane({}, page.getByRole("cell", { name: "セル 1" }));
    const cell = page.getByRole("cell", { name: "セル 1" }).element();
    await drag(cell, { x: -300, y: 0 });
    await expectOnCard(0, 2);
  });
});

const withFakeTimeouts = async (run: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
};

describe("長押しで始まった指", () => {
  it("長押しの後に横に動かしても、送らない", async () => {
    await openLane();
    await deckIsReady();
    const target = rowBody(1, 1).element();
    const c = centerOf(target);
    await withFakeTimeouts(async () => {
      const f = finger(target);
      await f.down(c);
      vi.advanceTimersByTime(HOLD_MS);
      await f.move({ x: c.x - 200, y: c.y });
      await f.up();
    });
    // 次のカードへ送っていなければ、ここで右向きのキーが 1 枚目から 2 枚目へ着く。
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
  });

  it("長押しの指を離した後に置いた、次の指は、横に動かすと送る", async () => {
    await openLane();
    await deckIsReady();
    const target = rowBody(1, 1).element();
    const c = centerOf(target);
    await withFakeTimeouts(async () => {
      const first = finger(target);
      await first.down(c);
      vi.advanceTimersByTime(HOLD_MS);
      await first.up();
    });
    await drag(target, { x: -300, y: 0 });
    await expectOnCard(0, 2);
  });
});

const SELECTED = "選んだ文";
const NOT_SELECTED = "選んでいない文";
const withSelectableCard = () => {
  const [, ...rest] = cardsOf("action", 1, 3);
  withFirstRow({
    cards: [
      {
        ...card("action", 1, [
          { part: "text", body: `${SELECTED}\n\n${NOT_SELECTED}` },
        ]),
        key: "t",
        card_id: 9001,
      },
      ...rest,
    ],
  });
};
const selectChildrenOf = (el: Element) => {
  getSelection()?.selectAllChildren(el);
};
const selectedText = () => getSelection()?.toString() ?? "";
// 選んだ範囲（Selection の Range）の getClientRects の矩形から点を取るのは、段落の要素の中心が、文字の右の余白に当たることがあるため。
const onSelectedText = () => {
  const r = getSelection()?.getRangeAt(0).getClientRects()[0];
  if (r === undefined) {
    throw new Error("選んだ範囲が無い");
  }
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

describe("文字を選んだ範囲", () => {
  beforeEach(() => {
    withSelectableCard();
  });

  it("選んだ範囲の上で置いた指は、横に動かしても送らず、選択も外さない", async () => {
    await openLane({}, page.getByText(SELECTED, { exact: true }));
    const selected = page.getByText(SELECTED, { exact: true }).element();
    selectChildrenOf(selected);
    await swipe(selected, { x: -200, y: 0 }, onSelectedText());
    expect(selectedText()).toBe(SELECTED);
    await pressOnProg(0, "{ArrowRight}");
    await expectOnCard(0, 2);
  });

  it("選んだ範囲の外で置いた指が横に動くと、選択を外して送る", async () => {
    await openLane({}, page.getByText(SELECTED, { exact: true }));
    selectChildrenOf(page.getByText(SELECTED, { exact: true }).element());
    await drag(page.getByText(NOT_SELECTED, { exact: true }).element(), {
      x: -300,
      y: 0,
    });
    await expectOnCard(0, 2);
    expect(selectedText()).toBe("");
  });

  it("選んだ範囲が、束の外（下の段の「↓ 番号」）にあっても、範囲の外で置いた指が動くと、選択を外して送る", async () => {
    await openLane({}, page.getByText(SELECTED, { exact: true }));
    selectChildrenOf(page.getByRole("button", { name: "次の行 N2" }).element());
    await drag(page.getByText(NOT_SELECTED, { exact: true }).element(), {
      x: -300,
      y: 0,
    });
    await expectOnCard(0, 2);
    expect(selectedText()).toBe("");
  });
});

// SessionPage.tsx が Screen に渡す key は、TanStack Query の cache に中身がある先へ戻るテストでしか確かめられない。
// 初めて訪れる先は読み込み中の画面を挟むので、key が無くても useScreenPlace の place が引き継がれない。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, holdLoad, newServer } from "./gateway-fake";
import { action, sessionRow } from "./gateway-seed";
import {
  moreButton,
  openScreen,
  rail,
  returnToPage,
  shown,
} from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};
const sheet = () => page.getByRole("dialog", { name: "見る範囲" });
const tabBar = () => page.getByRole("tablist", { name: "表示するもの" });
const appLink = () =>
  page.getByRole("link", { name: "Claude アプリでこのセッションを開く" });
const SCOPE_OPEN = "未処理と画面で返事したもの";
const SCOPE_ALL = "決着したものも含めて全部";

async function moveBy(name: string) {
  await userEvent.click(moreButton());
  await userEvent.click(sheet().getByRole("link", { name }));
  await expect.element(sheet()).not.toBeInTheDocument();
}

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9, { seen_through: 9 }), action(10), action(11)],
    elsewhere: {
      cse_0002abcd: { actions: [action(20), action(21)], requests: [] },
    },
    sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("見る範囲とセッションを移る", () => {
  it("⋯ のシートで他のセッションを押すと、見る範囲を引き継がず、移った先で決めて開く", async () => {
    const router = await openScreen("/sessions/s1?scope=all");
    await moveBy("o/r · abcd");
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/sessions/cse_0002abcd");
    });
    await onRow("N20", "Action 20");
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?at=N20");
    });
  });

  it("見る範囲を替えて元に戻すと、手元に中身があっても、位置を引き継がず、開く所で開き直す", async () => {
    const router = await openScreen("/sessions/s1");
    await onRow("N10", "Action 10");
    await moveBy(SCOPE_ALL);
    await onRow("N11", "Action 11");
    await moveBy(SCOPE_OPEN);
    await onRow("N10", "Action 10");
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?scope=open&at=N10");
    });
  });

  it("他のセッションへ移って戻ると、手元に中身があっても、位置を引き継がず、開く所で開き直す", async () => {
    const router = await openScreen("/sessions/s1?at=N11");
    await onRow("N11", "Action 11");
    await moveBy("o/r · abcd");
    await onRow("N20", "Action 20");
    await moveBy("o/r · s1");
    await onRow("N10", "Action 10");
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?at=N10");
    });
  });

  it("移った先の中身が届くまでも、上の行と下のバーを出し、届くとその中身を出す", async () => {
    const release = holdLoad(fakeState.server, "cse_0002abcd");
    await openScreen("/sessions/s1");
    await moveBy("o/r · abcd");
    await expect.element(page.getByText("abcd", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("tablist", { name: "表示するもの" }))
      .toBeVisible();
    await expect.element(appLink()).not.toBeInTheDocument();
    release();
    await onRow("N20", "Action 20");
    await expect.element(appLink()).toBeVisible();
  });

  it("移っても、中身が届くまでと届いた後のどちらも、下のバーを作り直さず、同じ要素のまま出す", async () => {
    const release = holdLoad(fakeState.server, "cse_0002abcd");
    await openScreen("/sessions/s1");
    const bar = tabBar().element();
    await moveBy("o/r · abcd");
    await expect.element(page.getByText("abcd", { exact: true })).toBeVisible();
    expect(tabBar().element()).toBe(bar);
    release();
    await onRow("N20", "Action 20");
    expect(tabBar().element()).toBe(bar);
  });

  // シートを開いたまま読み込めない先へ移すと、シートを閉じる操作を通らずに、Screen.tsx の useScopeSheet が移ったことでシートを閉じる。
  // そのときにも setHold("scope", false) を呼ぶかを確かめるため、この形で移す。
  it("⋯ のシートを開いたまま読み込めない先へ移っても、戻ってくると、その先を読み直す", async () => {
    const { server } = fakeState;
    const router = await openScreen("/sessions/s1");
    await userEvent.click(moreButton());
    await expect.element(sheet()).toBeVisible();
    await router.navigate("/sessions/cse_0003ffff");
    // retry までは、TanStack Query の既定の retryDelay で 1 秒あく。
    await expect
      .element(page.getByText("このセッションの記録はありません"), {
        timeout: 3000,
      })
      .toBeVisible();
    server.elsewhere.cse_0003ffff = { actions: [action(30)], requests: [] };
    returnToPage();
    await expect.element(shown("action", 30)).toBeInTheDocument();
  });
});

describe("⋯ のシートが開いているあいだの PageDown", () => {
  it("行を送らない。シートを閉じると、また送る", async () => {
    await openScreen("/sessions/s1?at=N10");
    await userEvent.click(moreButton());
    await expect.element(sheet()).toBeVisible();
    await userEvent.keyboard("{PageDown}");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await onRow("N10", "Action 10");
    await userEvent.keyboard("{PageDown}");
    await onRow("N11", "Action 11");
  });
});

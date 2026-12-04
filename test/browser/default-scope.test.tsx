import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type {
  DecisionRow,
  RequestDecisionRow,
} from "../../shared/model/actions";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, settleOnServer } from "./gateway-fake";
import { action, request, sessionRow } from "./gateway-seed";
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

const row = {
  idx: 1,
  actor: "agent" as const,
  choice_key: null,
  reason: null,
  note: null,
  decided_at: "2026-11-16T12:00:00Z",
  decided_turn: 1,
};
const settledAction = (seq: number) =>
  action(seq, { current: { ...row, kind: "approved" } satisfies DecisionRow });
const settledRequest = (seq: number) =>
  request(seq, {
    current: { ...row, kind: "completed" } satisfies RequestDecisionRow,
  });

const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};
const emptyOpen = () =>
  page.getByRole("tabpanel").getByRole("img", { name: "ありません" });
const sheet = () => page.getByRole("dialog", { name: "見る範囲" });

async function moveBy(name: string) {
  await userEvent.click(moreButton());
  await userEvent.click(sheet().getByRole("link", { name }));
  await expect.element(sheet()).not.toBeInTheDocument();
}

beforeEach(() => {
  queryClient.clear();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("見る範囲の指定が URL に無いとき", () => {
  it("決めることに未処理があれば、未処理で開く（決着済みの行は出さない）", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4), action(5)],
      requests: [settledRequest(5)],
    });
    await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await expect.element(shown("action", 3)).not.toBeInTheDocument();
  });

  it("お願いにだけ未処理があっても、未処理で開く", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3)],
      requests: [settledRequest(5), request(6), request(7)],
    });
    await openScreen("/sessions/s1");
    await onRow("N6", "Request 6");
    await expect.element(shown("request", 5)).not.toBeInTheDocument();
  });

  it("どちらにも未処理が無ければ、履歴で開き、いちばん新しく出した行で開く", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), settledAction(4)],
      requests: [settledRequest(5), settledRequest(6)],
    });
    await openScreen("/sessions/s1");
    await onRow("N6", "Request 6");
    await expect.element(shown("request", 5)).toBeInTheDocument();
    await userEvent.click(page.getByRole("tab", { name: "決めること" }));
    await onRow("N4", "Action 4");
  });

  it("お願いのタブで開くときは、読み込み中から着くまで、決めることのタブを選ばない", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), settledAction(4)],
      requests: [settledRequest(5), settledRequest(6)],
    });
    const selected = new Set<string>();
    const watch = () => {
      const tab = document.querySelector('[role="tab"][aria-selected="true"]');
      selected.add(tab?.getAttribute("aria-label") ?? "-");
    };
    const observer = new MutationObserver(watch);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    let polling = true;
    const poll = () => {
      watch();
      if (polling) {
        requestAnimationFrame(poll);
      }
    };
    requestAnimationFrame(poll);
    try {
      const router = await openScreen("/sessions/s1");
      await onRow("N6", "Request 6");
      await expect
        .poll(() => router.state.location.search)
        .toContain("tab=requests");
    } finally {
      polling = false;
      observer.disconnect();
    }
    expect(selected.has("お願い")).toBe(true);
    expect(selected.has("決めること")).toBe(false);
  });

  it("手元に前の未処理の中身があっても、読み直した結果で決める", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4), action(5)],
      elsewhere: {
        cse_0002abcd: { actions: [action(20), action(21)], requests: [] },
      },
      sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
    });
    const router = await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await moveBy("o/r · abcd");
    await onRow("N20", "Action 20");
    settleOnServer(fakeState.server, "action", 4);
    settleOnServer(fakeState.server, "action", 5);
    await router.navigate("/sessions/s1");
    await onRow("N5", "Action 5");
    await expect.element(shown("action", 3)).toBeInTheDocument();
  });

  it("一度開いたあとで未処理が無くなっても、見る範囲を履歴へ切り替えない", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4), action(5)],
    });
    await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    settleOnServer(fakeState.server, "action", 4);
    settleOnServer(fakeState.server, "action", 5);
    returnToPage();
    await expect.element(emptyOpen()).toBeVisible();
    await expect.element(shown("action", 4)).not.toBeInTheDocument();
    await expect.element(shown("action", 3)).not.toBeInTheDocument();
  });

  it("読み込めなかったときは、その旨を出し、戻ってきて読み直せたら、そこから決める", async () => {
    fakeState.server = newServer({ actions: [action(4), action(5)] });
    const router = await openScreen("/sessions/s1");
    await router.navigate("/sessions/cse_0003ffff");
    // retry までは、TanStack Query の既定の retryDelay で 1 秒あく。
    await expect
      .element(page.getByText("このセッションの記録はありません"), {
        timeout: 3000,
      })
      .toBeVisible();
    fakeState.server.elsewhere.cse_0003ffff = {
      actions: [settledAction(30), settledAction(31)],
      requests: [],
    };
    returnToPage();
    await onRow("N31", "Action 31");
  });

  it("手元に前の中身があっても、読み直しに失敗したら、前の中身で決めず、失敗を出す", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4), action(5)],
      elsewhere: {
        cse_0002abcd: { actions: [action(20), action(21)], requests: [] },
      },
      sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
    });
    const router = await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await moveBy("o/r · abcd");
    await onRow("N20", "Action 20");
    fakeState.server.failing.add("loadScreen");
    settleOnServer(fakeState.server, "action", 4);
    settleOnServer(fakeState.server, "action", 5);
    await router.navigate("/sessions/s1");
    await expect
      .element(page.getByText("読み込めませんでした", { exact: false }), {
        timeout: 3000,
      })
      .toBeVisible();
    await expect.element(shown("action", 4)).not.toBeInTheDocument();
    fakeState.server.failing.delete("loadScreen");
    returnToPage();
    await onRow("N5", "Action 5");
    await expect.element(shown("action", 3)).toBeInTheDocument();
  });
});

describe("⋯ のシートでセッションを移る", () => {
  const other = {
    actions: [settledAction(20), action(21), action(22)],
    requests: [],
  };

  it("見る範囲を引き継がず、移った先に未処理があれば、履歴に決めたセッションからでも未処理で開く", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), settledAction(4)],
      elsewhere: { cse_0002abcd: other },
      sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
    });
    const router = await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await moveBy("o/r · abcd");
    await onRow("N21", "Action 21");
    await expect.element(shown("action", 20)).not.toBeInTheDocument();
    expect(router.state.location.search).not.toContain("scope");
  });

  it("見る範囲を引き継がず、移った先に未処理が無ければ、未処理に決めたセッションからでも履歴で開く", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4), action(5)],
      elsewhere: {
        cse_0002abcd: {
          actions: [settledAction(20), settledAction(21)],
          requests: [],
        },
      },
      sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
    });
    await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await moveBy("o/r · abcd");
    await onRow("N21", "Action 21");
    await expect.element(shown("action", 20)).toBeInTheDocument();
  });

  it("URL で見る範囲を指したセッションからも、引き継がず、移った先で決める", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), settledAction(4)],
      elsewhere: { cse_0002abcd: other },
      sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
    });
    await openScreen("/sessions/s1?scope=all");
    await moveBy("o/r · abcd");
    await onRow("N21", "Action 21");
    await expect.element(shown("action", 20)).not.toBeInTheDocument();
  });
});

describe("⋯ のシートで、今の見る範囲と同じものを押す", () => {
  it("URL に見る範囲が無く、自動で決めた範囲を見ているときは、移らず、位置もそのまま", async () => {
    fakeState.server = newServer({
      actions: [action(4), action(5), action(6)],
      sessions: [sessionRow("s1")],
    });
    const router = await openScreen("/sessions/s1");
    await onRow("N4", "Action 4");
    await userEvent.keyboard("{PageDown}");
    await onRow("N5", "Action 5");
    await userEvent.click(moreButton());
    await userEvent.click(
      sheet().getByRole("link", { name: "未処理と画面で返事したもの" }),
    );
    await expect.element(sheet()).not.toBeInTheDocument();
    await onRow("N5", "Action 5");
    expect(router.state.location.search).not.toContain("scope");
  });
});

describe("見る範囲を URL で指したとき", () => {
  it("scope=all なら、未処理があっても履歴で開く", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3), action(4)],
    });
    await openScreen("/sessions/s1?scope=all");
    await expect.element(shown("action", 3)).toBeInTheDocument();
  });

  it("scope=open なら、未処理が無くても履歴へ切り替えず、未処理で開く", async () => {
    fakeState.server = newServer({ actions: [settledAction(3)] });
    await openScreen("/sessions/s1?scope=open");
    await expect.element(emptyOpen()).toBeVisible();
    await expect.element(shown("action", 3)).not.toBeInTheDocument();
  });
});

describe("⋯ のシートで見る範囲を選ぶ", () => {
  it("未処理が無いセッションで未処理を選ぶと、未処理で開き、履歴に戻されない", async () => {
    fakeState.server = newServer({
      actions: [settledAction(3)],
      sessions: [sessionRow("s1")],
    });
    const router = await openScreen("/sessions/s1");
    await expect.element(shown("action", 3)).toBeInTheDocument();
    await userEvent.click(moreButton());
    await userEvent.click(
      sheet().getByRole("link", { name: "未処理と画面で返事したもの" }),
    );
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect.element(emptyOpen()).toBeVisible();
    await expect.element(shown("action", 3)).not.toBeInTheDocument();
    expect(router.state.location.search).toContain("scope=open");
  });
});

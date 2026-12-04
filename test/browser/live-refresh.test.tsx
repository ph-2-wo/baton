import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { dropChanges, notifyChanged, restoreChanges } from "./changes-fake";
import {
  fakeState,
  holdLoadReply,
  newServer,
  settleOnServer,
} from "./gateway-fake";
import { action, HOME, request } from "./gateway-seed";
import {
  goneMark,
  leavePage,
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
const commentButton = () =>
  page
    .getByRole("tablist", { name: "表示するもの" })
    .getByRole("button", { name: "コメント" });
const box = () => page.getByRole("textbox", { name: "コメント" });

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9), action(10), action(11)],
    requests: [request(5), request(6), request(7)],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("変化の知らせを受けたときの読み直し", () => {
  it("知らせを受けると、戻る操作なしで、新しい行を出す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    fakeState.server.actions.push(action(12));
    notifyChanged(fakeState.server);
    await expect.element(shown("action", 12)).toBeInTheDocument();
  });

  it("切れているあいだの変化も、繋がり直したときに読み直して出す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    dropChanges(fakeState.server);
    // 切れたときの読み直しが終わってから足し、繋がり直したときの読み直しで出ることを見る。
    await vi.waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    fakeState.server.actions.push(action(12));
    restoreChanges(fakeState.server);
    // 時間切れを、切れているあいだの一定の間隔の読み直し（liveState.ts の 3 秒）より短くする。
    // 繋がり直したときの読み直しで出たことを見るため。
    await expect
      .element(shown("action", 12), { timeout: 2000 })
      .toBeInTheDocument();
  });

  it("コメントのシートを開いているあいだに来た知らせは、閉じたときに読み直す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    await userEvent.click(commentButton());
    await expect.element(box()).toBeVisible();
    fakeState.server.actions.push(action(12));
    notifyChanged(fakeState.server);
    await userEvent.keyboard("{Escape}");
    await expect.element(shown("action", 12)).toBeInTheDocument();
  });

  it("画面が隠れているあいだに来た知らせは、見えるようになったときに読み直す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    leavePage();
    fakeState.server.actions.push(action(12));
    notifyChanged(fakeState.server);
    returnToPage();
    await expect.element(shown("action", 12)).toBeInTheDocument();
  });
});

describe("読み直しで今いる行が並びから外れたとき", () => {
  it.each([
    {
      name: "決めること",
      url: "/sessions/s1?scope=open&at=N10",
      kind: "action",
      seq: 10,
      title: "Action 10",
    },
    {
      name: "お願い",
      url: "/sessions/s1?scope=open&tab=requests&at=N6",
      kind: "request",
      seq: 6,
      title: "Request 6",
    },
  ] as const)(
    "$name のタブで、知らせで読み直しても、今いる行を出したままにし、外れた印を出す",
    async ({ url, kind, seq, title }) => {
      await openScreen(url);
      settleOnServer(fakeState.server, kind, seq);
      fakeState.server.actions.push(action(12));
      notifyChanged(fakeState.server);
      await expect.element(shown("action", 12)).toBeInTheDocument();
      await onRow(`N${String(seq)}`, title);
      await expect.element(goneMark()).toBeVisible();
    },
  );

  it("別の行へ移った後の読み直しで、残した行を外す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N10");
    settleOnServer(fakeState.server, "action", 10);
    notifyChanged(fakeState.server);
    await expect.element(goneMark()).toBeVisible();
    await userEvent.keyboard("{PageDown}");
    await onRow("N11", "Action 11");
    notifyChanged(fakeState.server);
    await expect.element(shown("action", 10)).not.toBeInTheDocument();
    await onRow("N11", "Action 11");
  });

  it("画面が隠れて戻ったときは、残る次の行へ移る", async () => {
    await openScreen("/sessions/s1?scope=open&at=N10");
    settleOnServer(fakeState.server, "action", 10);
    returnToPage();
    await onRow("N11", "Action 11");
    await expect.element(goneMark()).not.toBeInTheDocument();
  });

  it("隠れる前に読んだ中身が戻った後に届いても、その後の読み直しで外れた行は残さず、次の行へ移る", async () => {
    await openScreen("/sessions/s1?scope=open&at=N10");
    await onRow("N10", "Action 10");
    const release = holdLoadReply(fakeState.server, HOME);
    const before = fakeState.server.loads;
    notifyChanged(fakeState.server);
    await vi.waitFor(() => {
      expect(fakeState.server.loads).toBeGreaterThan(before);
    });
    settleOnServer(fakeState.server, "action", 10);
    returnToPage();
    release();
    await vi.waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    notifyChanged(fakeState.server);
    await onRow("N11", "Action 11");
    await expect.element(goneMark()).not.toBeInTheDocument();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { notifyChanged } from "./changes-fake";
import { fakeState, newServer, settleOnServer } from "./gateway-fake";
import { action, request } from "./gateway-seed";
import {
  GRID_WINDOW,
  NARROW,
  open as openWide,
  resize,
  sidebar,
  sidebarToggle,
} from "./pc-helpers";
import {
  goneMark,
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
const choice = (name: string) => page.getByRole("button", { name });

beforeEach(() => {
  queryClient.clear();
  fakeState.server = newServer({
    actions: [action(9), action(10), action(11)],
    requests: [request(5), request(6)],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

const settleWrites = () =>
  vi.waitFor(() => {
    expect(queryClient.isMutating()).toBe(0);
  });

async function readAgain() {
  const before = fakeState.server.loads;
  notifyChanged(fakeState.server);
  await vi.waitFor(() => {
    expect(fakeState.server.loads).toBeGreaterThan(before);
    expect(queryClient.isFetching()).toBe(0);
  });
}

// 別の端末で押した選択肢を外したときと同じに、action を未処理に戻す。
const reopenOnServer = (seq: number) => {
  fakeState.server.actions = fakeState.server.actions.map((a) =>
    a.seq === seq ? { ...a, current: null } : a,
  );
};

async function pressedN9() {
  await userEvent.click(choice("A9 を進める"));
  await userEvent.keyboard("{PageDown}");
  await onRow("N10", "Action 10");
  await settleWrites();
  await readAgain();
}

describe("選択肢か「やった」を押した行", () => {
  it.each([
    {
      name: "選択肢",
      at: "at=N9",
      press: () => choice("A9 を進める"),
      kind: "action",
      seq: 9,
      title: "Action 9",
      next: "N10 Action 10",
    },
    {
      name: "やった",
      at: "tab=requests&at=N5",
      press: () =>
        page.getByRole("button", { name: "やった", exact: true }).first(),
      kind: "request",
      seq: 5,
      title: "Request 5",
      next: "N6 Request 6",
    },
  ] as const)(
    "$name を押して次の行へ移った後の読み直しで外れても、残し、戻ると外れた印を出す",
    async ({ at, press, kind, seq, title, next }) => {
      await openScreen(`/sessions/s1?scope=open&${at}`);
      await userEvent.click(press());
      await userEvent.keyboard("{PageDown}");
      await expect.element(rail()).toHaveAttribute("aria-valuetext", next);
      await settleWrites();
      await readAgain();
      await expect.element(shown(kind, seq)).toBeInTheDocument();
      await userEvent.keyboard("{PageUp}");
      await onRow(`N${String(seq)}`, title);
      await expect.element(goneMark()).toBeVisible();
    },
  );

  it.each([
    {
      name: "選択肢",
      at: "at=N9",
      write: "putChoice",
      press: () => choice("A9 を進める"),
      kind: "action",
      seq: 9,
      next: "N10 Action 10",
    },
    {
      name: "やった",
      at: "tab=requests&at=N5",
      write: "putDone",
      press: () =>
        page.getByRole("button", { name: "やった", exact: true }).first(),
      kind: "request",
      seq: 5,
      next: "N6 Request 6",
    },
  ] as const)(
    "$name の保存に失敗した行は、別の端末で決まって外れたら、残さない",
    async ({ at, write, press, kind, seq, next }) => {
      fakeState.server.failing.add(write);
      await openScreen(`/sessions/s1?scope=open&${at}`);
      await userEvent.click(press());
      await userEvent.keyboard("{PageDown}");
      await expect.element(rail()).toHaveAttribute("aria-valuetext", next);
      await settleWrites();
      settleOnServer(fakeState.server, kind, seq);
      await readAgain();
      await expect.element(shown(kind, seq)).not.toBeInTheDocument();
    },
  );

  it("タブを替えた後の読み直しで外れても、残す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    await userEvent.click(choice("A9 を進める"));
    await userEvent.click(page.getByRole("tab", { name: "お願い" }));
    await settleWrites();
    await readAgain();
    await userEvent.click(page.getByRole("tab", { name: "決めること" }));
    await onRow("N9", "Action 9");
    await expect.element(goneMark()).toBeVisible();
  });

  it("画面が隠れて戻った後の読み直しで外す", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    await pressedN9();
    await expect.element(shown("action", 9)).toBeInTheDocument();
    returnToPage();
    await expect.element(shown("action", 9)).not.toBeInTheDocument();
    await onRow("N10", "Action 10");
  });

  it.each([
    {
      name: "決めること",
      at: "at=N9",
      press: () => choice("A9 を進める"),
      kind: "action",
      seq: 9,
      next: "N10 Action 10",
      reissue: () => {
        fakeState.server.actions.push(action(12, { replaces_seq: 9 }));
      },
      seqAfter: 12,
    },
    {
      name: "お願い",
      at: "tab=requests&at=N5",
      press: () =>
        page.getByRole("button", { name: "やった", exact: true }).first(),
      kind: "request",
      seq: 5,
      next: "N6 Request 6",
      reissue: () => {
        fakeState.server.requests.push(request(7, { replaces_seq: 5 }));
      },
      seqAfter: 7,
    },
  ] as const)(
    "$name のタブで、出し直されたら、読み直しで外す",
    async ({ at, press, kind, seq, next, reissue, seqAfter }) => {
      await openScreen(`/sessions/s1?scope=open&${at}`);
      await userEvent.click(press());
      await userEvent.keyboard("{PageDown}");
      await expect.element(rail()).toHaveAttribute("aria-valuetext", next);
      await settleWrites();
      await readAgain();
      await expect.element(shown(kind, seq)).toBeInTheDocument();
      reissue();
      await readAgain();
      await expect.element(shown(kind, seqAfter)).toBeInTheDocument();
      await expect.element(shown(kind, seq)).not.toBeInTheDocument();
    },
  );

  it("他のセッションへ移って戻った後は、押す前と同じに、読み直しで外す", async () => {
    fakeState.server.elsewhere = {
      cse_0002abcd: { actions: [action(20), action(21)], requests: [] },
    };
    const router = await openScreen("/sessions/s1?scope=open&at=N9");
    await userEvent.click(choice("A9 を進める"));
    await settleWrites();
    await router.navigate("/sessions/cse_0002abcd?scope=open");
    await onRow("N20", "Action 20");
    reopenOnServer(9);
    await router.navigate("/sessions/s1?scope=open&at=N10");
    await expect.element(shown("action", 9)).toBeInTheDocument();
    settleOnServer(fakeState.server, "action", 9);
    await readAgain();
    await expect.element(shown("action", 9)).not.toBeInTheDocument();
    await onRow("N10", "Action 10");
  });

  it("外れた印を押すと、その行だけを外し、残る次の行へ移る", async () => {
    await openScreen("/sessions/s1?scope=open&at=N9");
    await userEvent.click(choice("A9 を進める"));
    await userEvent.keyboard("{PageDown}");
    await onRow("N10", "Action 10");
    await userEvent.click(choice("A10 を進める"));
    await userEvent.keyboard("{PageDown}");
    await onRow("N11", "Action 11");
    await settleWrites();
    await readAgain();
    await userEvent.keyboard("{PageUp}");
    await onRow("N10", "Action 10");
    await userEvent.click(goneMark());
    await onRow("N11", "Action 11");
    await expect.element(shown("action", 10)).not.toBeInTheDocument();
    await expect.element(shown("action", 9)).toBeInTheDocument();
  });
});

describe("840px 以上の画面", () => {
  it("押して残した行を、サイドバーの行の一覧と左端の行の並びにも出す", async () => {
    await resize(GRID_WINDOW);
    await openWide("/sessions/s1?scope=open&at=N9");
    await expect.element(shown("action", 9)).toBeInViewport({ ratio: 0.5 });
    // pressedN9 の中の rail() は、サイドバーが開いている間は当たらないので、閉じてから呼ぶ。
    await userEvent.click(sidebarToggle());
    await pressedN9();
    await expect.element(rail()).toHaveAttribute("aria-valuemax", "3");
    await userEvent.click(sidebarToggle());
    await expect
      .element(sidebar().getByRole("button", { name: /^N9/u }))
      .toBeVisible();
  });
});

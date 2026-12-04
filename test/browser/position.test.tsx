import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, settleOnServer } from "./gateway-fake";
import { action, request } from "./gateway-seed";
import { openScreen, rail, returnToPage, shown } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};
const expectShowsAction = async (seq: number) => {
  await expect.element(shown("action", seq)).toBeInViewport({ ratio: 0.5 });
};
const tab = (name: "お願い" | "決めること") => page.getByRole("tab", { name });
const searchOf = (router: Awaited<ReturnType<typeof openScreen>>) =>
  router.state.location.search;

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9, { seen_through: 9 }), action(10), action(11)],
    requests: [request(5, { seen_through: 5 }), request(6), request(7)],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("画面を開くときの位置と URL", () => {
  it("URL に位置が無いとき、いちばん新しく出したもののタブで、見た版でない行の一つめで開き、開いた所を URL に残す", async () => {
    const router = await openScreen("/sessions/s1");
    await onRow("N6", "Request 6");
    await vi.waitFor(() => {
      expect(searchOf(router)).toBe("?tab=requests&at=N6");
    });
  });

  it("URL に位置があるとき、そのタブのその行で開き、URL は変えない", async () => {
    const router = await openScreen("/sessions/s1?at=N11");
    await onRow("N11", "Action 11");
    expect(searchOf(router)).toBe("?at=N11");
  });

  it("開いたタブでない方のタブは、そのタブで見た版でない行の一つめで開き、切り替えると URL に残す", async () => {
    const router = await openScreen("/sessions/s1");
    await userEvent.click(tab("決めること"));
    await onRow("N10", "Action 10");
    expect(searchOf(router)).toBe("?at=N10");
  });

  it("↓ の番号のボタンで次の行へ移ると、その行を URL に残す", async () => {
    const router = await openScreen("/sessions/s1?at=N10");
    await userEvent.click(page.getByRole("button", { name: "次の行 N11" }));
    await onRow("N11", "Action 11");
    expect(searchOf(router)).toBe("?at=N11");
  });

  const overlapping = () => {
    fakeState.server = newServer({
      actions: [action(10), action(11)],
      requests: [
        request(11, { type: "report", created_at: "2026-11-16T12:00:00Z" }),
      ],
    });
  };

  it("決めることのタブに同じ番号の行がほかにもあるときは、移った行の種類も URL に残す", async () => {
    overlapping();
    const router = await openScreen("/sessions/s1?at=N11");
    await onRow("N11", "Action 11");
    await userEvent.keyboard("{PageDown}");
    await onRow("N11", "Request 11");
    expect(searchOf(router)).toBe("?at=N11&kind=request");
  });

  it("URL に種類があるときは、同じ番号の行のうち、その種類の行で開く", async () => {
    overlapping();
    const router = await openScreen("/sessions/s1?at=N11&kind=request");
    await onRow("N11", "Request 11");
    expect(searchOf(router)).toBe("?at=N11&kind=request");
  });
});

describe("URL に位置を書くときの履歴", () => {
  it("開いた所・タブを替えた所・↓ で移った行を URL に書いても、戻るとこの画面の前の所へ着く", async () => {
    const router = await openScreen("/sessions/s1", ["/sessions/s9"]);
    await vi.waitFor(() => {
      expect(searchOf(router)).toBe("?tab=requests&at=N6");
    });
    await userEvent.click(tab("決めること"));
    await userEvent.click(page.getByRole("button", { name: "次の行 N11" }));
    await onRow("N11", "Action 11");
    expect(searchOf(router)).toBe("?at=N11");
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe("/sessions/s9");
  });
});

describe("読み直しで今いる行が縦の並びから外れたとき", () => {
  it.each([
    {
      name: "決めること",
      url: "/sessions/s1?at=N10",
      settle: () => {
        settleOnServer(fakeState.server, "action", 10);
      },
      id: "N11",
      title: "Action 11",
    },
    {
      name: "お願い",
      url: "/sessions/s1?tab=requests&at=N6",
      settle: () => {
        settleOnServer(fakeState.server, "request", 6);
      },
      id: "N7",
      title: "Request 7",
    },
  ])(
    "$name のタブでは、外れる前に後ろにあった行のうち、残る最初の行へ移る",
    async ({ url, settle, id, title }) => {
      await openScreen(url);
      settle();
      returnToPage();
      await expect
        .element(rail())
        .toHaveAttribute("aria-valuetext", `${id} ${title}`);
    },
  );
});

describe("PageDown・PageUp で行を送る", () => {
  it("最後の行で PageDown を押しても、後ろへ送らない", async () => {
    await openScreen("/sessions/s1?at=N11");
    await onRow("N11", "Action 11");
    await userEvent.keyboard("{PageDown}");
    await userEvent.keyboard("{PageUp}");
    await onRow("N10", "Action 10");
    await expectShowsAction(10);
  });

  it("最初の行で PageUp を押しても、前へ送らない", async () => {
    await openScreen("/sessions/s1?at=N9");
    await onRow("N9", "Action 9");
    await userEvent.keyboard("{PageUp}");
    await userEvent.keyboard("{PageDown}");
    await onRow("N10", "Action 10");
    await expectShowsAction(10);
  });
});

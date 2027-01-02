import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { notifyChanged } from "./changes-fake";
import {
  fakeState,
  holdWrites,
  newServer,
  savedChoice,
  savedTexts,
  seedEarlier,
  settleOnServer,
} from "./gateway-fake";
import { action, chainOf, comment, request } from "./gateway-seed";
import {
  commentTool,
  GRID_WINDOW,
  NARROW,
  open as openWide,
  resize,
} from "./pc-helpers";
import {
  goneMark,
  leavePage,
  openScreen,
  rail,
  showPage,
  shown,
} from "./screen-helpers";
import { cardOf } from "./card-helpers";
import { clockOf, headText } from "./version-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};
const choice = (name: string) => page.getByRole("button", { name });
const rowComment = () =>
  page
    .getByRole("tablist", { name: "表示するもの" })
    .getByRole("button", { name: "コメント" });
const commentBox = () => page.getByRole("textbox", { name: "コメント" });
const focusedHas = (l: Locator) =>
  l.element().closest(".row") === document.activeElement;

const twoChoices = (seq: number) =>
  action(seq, {
    choices: [
      {
        key: "ok",
        label: `A${String(seq)} を進める`,
        kind: "approved",
        reason: null,
        recommended: false,
      },
      {
        key: "no",
        label: `A${String(seq)} をやめる`,
        kind: "withdrawn",
        reason: "rejected",
        recommended: false,
      },
    ],
  });

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9), twoChoices(10), action(11)],
    requests: [request(5), request(6)],
  });
});

// vitest-browser-react は次のテストの beforeEach で unmount するので、clear() の前に cleanup で unmount する。
// clear() の後に前のテストの Screen が描き直されると、前のテストの FakeServer から読んだ中身が cache に残る。
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

// 読み直しで外れた N10 を、今いる行として残した画面を開く。
async function keptN10() {
  await openScreen("/sessions/s1?scope=open&at=N10");
  settleOnServer(fakeState.server, "action", 10);
  notifyChanged(fakeState.server);
  await expect.element(goneMark()).toBeVisible();
}

describe("残した行での操作", () => {
  it("残した行にコメントを書くと、その行のコメントに出る", async () => {
    await keptN10();
    await userEvent.click(rowComment());
    await userEvent.fill(commentBox(), "残した行へのコメント");
    await userEvent.click(page.getByRole("button", { name: "送る" }));
    await expect
      .element(page.getByRole("button", { name: /残した行へのコメント/u }))
      .toBeVisible();
    expect(savedTexts(fakeState.server, "action", 10)).toEqual([
      "残した行へのコメント",
    ]);
  });

  it("押して外れた行で別の選択肢を押すと、押した状態が替わる", async () => {
    await openScreen("/sessions/s1?scope=open&at=N10");
    await userEvent.click(choice("A10 を進める"));
    await expect
      .element(choice("A10 を進める"))
      .toHaveAttribute("aria-pressed", "true");
    notifyChanged(fakeState.server);
    await expect.element(goneMark()).toBeVisible();
    await userEvent.click(choice("A10 をやめる"));
    await expect
      .element(choice("A10 をやめる"))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(choice("A10 を進める"))
      .toHaveAttribute("aria-pressed", "false");
    expect(savedChoice(fakeState.server, 10)).toBe("no");
  });

  it.each([
    {
      name: "直す",
      act: async () => {
        await userEvent.fill(commentBox(), "直した文");
        await userEvent.click(page.getByRole("button", { name: "送る" }));
      },
      saved: ["直した文"],
    },
    {
      name: "消す",
      act: () =>
        userEvent.click(
          page.getByRole("button", { name: "このコメントを削除" }),
        ),
      saved: [],
    },
  ])(
    "残した行で前のバージョンに書いたコメントを $name と、その行のコメントに反映する",
    async ({ act, saved }) => {
      const same = [{ key: "a", body: "同じ本文です。" }];
      const { fields, earlier } = chainOf("action", {
        seqs: [8, 10],
        versions: [same, same],
        earlierFields: [{ title: "前の題" }],
      });
      fakeState.server = newServer({
        actions: [
          action(10, {
            ...fields,
            chain_comments: [comment(500, 8, "元の文")],
          }),
          action(11),
        ],
      });
      seedEarlier(fakeState.server, "action", 10, earlier);
      await keptN10();
      await userEvent.click(clockOf(cardOf("同じ本文です。")));
      await userEvent.click(
        page.getByRole("button", { name: /^バージョン1（N8）(?!と比べる)/u }),
      );
      await expect.element(headText("前の題")).toBeVisible();
      await userEvent.click(rowComment());
      await userEvent.click(page.getByRole("button", { name: /元の文/u }));
      await act();
      await vi.waitFor(() => {
        expect(savedTexts(fakeState.server, "action", 8)).toEqual(saved);
      });
      await expect
        .element(page.getByRole("button", { name: /元の文/u }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: /直した文/u }))
        .toHaveLength(saved.length);
      await userEvent.keyboard("{Escape}");
      await expect.element(goneMark()).toBeVisible();
    },
  );

  it.each([
    {
      name: "決めること",
      at: "at=N10",
      kind: "action",
      seq: 10,
      next: 11,
      search: "?scope=open&at=N11",
    },
    {
      name: "お願い",
      at: "tab=requests&at=N5",
      kind: "request",
      seq: 5,
      next: 6,
      search: "?scope=open&tab=requests&at=N6",
    },
  ] as const)(
    "$name のタブで、残した行の印を押すと、その行を外し、残る次の行へ移って URL に残す",
    async ({ at, kind, seq, next, search }) => {
      const router = await openScreen(`/sessions/s1?scope=open&${at}`);
      settleOnServer(fakeState.server, kind, seq);
      notifyChanged(fakeState.server);
      await userEvent.click(goneMark());
      await expect.element(shown(kind, next)).toBeInViewport({ ratio: 0.5 });
      await expect.element(shown(kind, seq)).not.toBeInTheDocument();
      expect(router.state.location.search).toBe(search);
      expect(focusedHas(shown(kind, next))).toBe(true);
    },
  );

  it.each([
    {
      name: "選択肢",
      at: "at=N10",
      write: "putChoice",
      press: () => choice("A10 を進める"),
      kind: "action",
      seq: 10,
      next: 11,
    },
    {
      name: "やった",
      at: "tab=requests&at=N5",
      write: "putDone",
      press: () =>
        page.getByRole("button", { name: "やった", exact: true }).first(),
      kind: "request",
      seq: 5,
      next: 6,
    },
  ] as const)(
    "$name を押してすぐ画面が隠れ、隠れているあいだに応答が返ると、戻った後の読み直しで押した行を外し、残る次の行へ移る",
    async ({ at, write, press, kind, seq, next }) => {
      await openScreen(`/sessions/s1?scope=open&${at}`);
      const release = holdWrites(fakeState.server, [write]);
      await userEvent.click(press());
      leavePage();
      release();
      await vi.waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
      });
      showPage();
      await expect.element(shown(kind, next)).toBeInViewport({ ratio: 0.5 });
      await expect.element(shown(kind, seq)).not.toBeInTheDocument();
      await expect.element(goneMark()).not.toBeInTheDocument();
    },
  );

  it.each([
    {
      name: "選択肢",
      at: "at=N10",
      tabs: ["お願い", "決めること"],
      kind: "action",
      seq: 10,
      act: () => userEvent.click(choice("A10 を進める")),
    },
    {
      name: "やった",
      at: "tab=requests&at=N5",
      tabs: ["決めること", "お願い"],
      kind: "request",
      seq: 5,
      act: () =>
        userEvent.click(
          page.getByRole("button", { name: "やった", exact: true }).first(),
        ),
    },
    {
      name: "コメント",
      at: "at=N10",
      tabs: ["お願い", "決めること"],
      kind: "action",
      seq: 10,
      act: async () => {
        await userEvent.click(rowComment());
        await userEvent.fill(commentBox(), "送ったコメント");
        await userEvent.click(page.getByRole("button", { name: "送る" }));
        await userEvent.keyboard("{Escape}");
        settleOnServer(fakeState.server, "action", 10);
      },
    },
  ] as const)(
    "タブを替えて戻ってから $name を送った行は、送った後の読み直しで外れても残す",
    async ({ at, tabs, kind, seq, act }) => {
      await openScreen(`/sessions/s1?scope=open&${at}`);
      for (const name of tabs) {
        await userEvent.click(page.getByRole("tab", { name }));
      }
      await act();
      await vi.waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
      });
      notifyChanged(fakeState.server);
      await expect.element(goneMark()).toBeVisible();
      await expect.element(shown(kind, seq)).toBeVisible();
    },
  );

  it("タブを替えた後の読み直しで、残した行を外し、戻ると残る次の行にいる", async () => {
    await keptN10();
    await userEvent.click(page.getByRole("tab", { name: "お願い" }));
    const before = fakeState.server.loads;
    notifyChanged(fakeState.server);
    await vi.waitFor(() => {
      expect(fakeState.server.loads).toBeGreaterThan(before);
      expect(queryClient.isFetching()).toBe(0);
    });
    await userEvent.click(page.getByRole("tab", { name: "決めること" }));
    await onRow("N11", "Action 11");
    await expect.element(shown("action", 10)).not.toBeInTheDocument();
  });
});

describe("840px 以上の画面", () => {
  it("残した行の印を押すと、その行を外し、残る次の行へ移って URL に残す", async () => {
    await resize(GRID_WINDOW);
    const router = await openWide("/sessions/s1?scope=open&at=N10");
    await expect.element(shown("action", 10)).toBeInViewport({ ratio: 0.5 });
    settleOnServer(fakeState.server, "action", 10);
    notifyChanged(fakeState.server);
    await userEvent.click(goneMark());
    await expect.element(shown("action", 11)).toBeInViewport({ ratio: 0.5 });
    await expect.element(shown("action", 10)).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?scope=open&at=N11");
    expect(focusedHas(shown("action", 11))).toBe(true);
  });
});

describe("840px 以上でコメントの欄を開いているあいだ", () => {
  it("知らせを受けると、欄を開いたまま読み直す", async () => {
    await resize(GRID_WINDOW);
    await openWide("/sessions/s1?scope=open&at=N9");
    await userEvent.click(commentTool());
    await expect
      .element(page.getByRole("textbox", { name: "コメント" }))
      .toBeVisible();
    fakeState.server.actions.push(action(12));
    notifyChanged(fakeState.server);
    await expect.element(shown("action", 12)).toBeInTheDocument();
    await expect
      .element(page.getByRole("textbox", { name: "コメント" }))
      .toBeVisible();
  });
});

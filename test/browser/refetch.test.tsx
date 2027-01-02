import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, savedChoice, savedTexts } from "./gateway-fake";
import {
  action,
  bodyOf,
  card,
  comment,
  HOME,
  sessionRow,
  term,
} from "./gateway-seed";
import {
  moreButton,
  openScreen as openScreenAt,
  returnToPage,
  shown as shownRow,
} from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

// shownRow は bodyOf の文を getByText で探すので、隠れたタブの Action も、DOM にあれば当たる。
const shown = (seq: number) => shownRow("action", seq);
const commentButton = () =>
  page
    .getByRole("tablist", { name: "表示するもの" })
    .getByRole("button", { name: "コメント" });
const box = () => page.getByRole("textbox", { name: "コメント" });
const listed = (text: RegExp) => page.getByRole("button", { name: text });
const send = () => page.getByRole("button", { name: "送る" });
const del = () => page.getByRole("button", { name: "このコメントを削除" });
const staleMark = () => page.getByRole("img", { name: "読み直せませんでした" });
const requestsTab = () => page.getByRole("tab", { name: "お願い" });

async function openScreen() {
  await openScreenAt(`/sessions/${HOME}`);
  await expect.element(shown(9)).toBeInTheDocument();
}

const addTwoOnServer = () => {
  fakeState.server.actions.push(action(10), action(11));
};

async function openCommentSheet() {
  await userEvent.click(commentButton());
  await expect.element(box()).toBeVisible();
}

async function closeCommentSheet() {
  await userEvent.keyboard("{Escape}");
  await expect.element(box()).not.toBeInTheDocument();
}

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9, { chain_comments: [comment(500, 9, "元のコメント")] })],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("画面に戻ったときの読み直し", () => {
  it.each([
    {
      how: "書きかけのまま閉じる",
      act: () => userEvent.fill(box(), "書きかけ"),
      saved: ["元のコメント"],
    },
    {
      how: "コメントを直してから閉じる",
      act: async () => {
        await userEvent.click(listed(/元のコメント/u));
        await userEvent.fill(box(), "直したコメント");
        await userEvent.click(send());
      },
      saved: ["直したコメント"],
    },
    {
      how: "コメントを消してから閉じる",
      act: async () => {
        await userEvent.click(listed(/元のコメント/u));
        await userEvent.click(del());
      },
      saved: [],
    },
  ])(
    "コメントのシートを閉じた後は、画面に戻ると一覧を読み直す（$how）",
    async ({ act, saved }) => {
      await openScreen();
      addTwoOnServer();
      await openCommentSheet();
      await act();
      await vi.waitFor(() => {
        expect(savedTexts(fakeState.server, "action", 9)).toEqual(saved);
      });
      await closeCommentSheet();
      returnToPage();
      await expect.element(shown(11)).toBeInTheDocument();
    },
  );

  it("コメントのシートを開いているあいだは、画面に戻ってコメントを送っても一覧を読み直さず、閉じて戻ると読み直す", async () => {
    await openScreen();
    addTwoOnServer();
    await openCommentSheet();
    returnToPage();
    await userEvent.fill(box(), "送るコメント");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "action", 9)).toEqual([
        "元のコメント",
        "送るコメント",
      ]);
    });
    // refetch が起きていれば確かめる前に render されるよう、続けて closeCommentSheet を待ってから、shown(11) が無いことを見る。
    await closeCommentSheet();
    expect(shown(11).query()).toBeNull();
    returnToPage();
    await expect.element(shown(11)).toBeInTheDocument();
  });
});

describe("選択肢を押したとき", () => {
  it("押したアクションは、画面に戻るまで一覧に残り、戻って読み直すと外れる", async () => {
    fakeState.server = newServer({ actions: [action(9), action(10)] });
    await openScreen();
    await userEvent.click(page.getByRole("button", { name: "A9 を進める" }));
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 9)).toBe("ok");
    });
    // refetch が起きていれば確かめる前に render されるよう、続けて requestsTab を押し、選ばれるのを待ってから見る。
    await userEvent.click(requestsTab());
    await expect
      .element(requestsTab())
      .toHaveAttribute("aria-selected", "true");
    expect(shown(9).query()).not.toBeNull();
    returnToPage();
    await expect.element(shown(9)).not.toBeInTheDocument();
  });
});

describe("読み直しの失敗", () => {
  it("読み直しに失敗しても手元の一覧は残り、上の行に印が出て、次に画面に戻って読み直せると消える", async () => {
    await openScreen();
    addTwoOnServer();
    fakeState.server.failing.add("loadScreen");
    returnToPage();
    // retry までは、TanStack Query の既定の retryDelay で 1 秒あく。
    await expect.element(staleMark(), { timeout: 3000 }).toBeVisible();
    expect(shown(9).query()).not.toBeNull();
    expect(shown(11).query()).toBeNull();
    fakeState.server.failing.delete("loadScreen");
    returnToPage();
    await expect.element(shown(11)).toBeInTheDocument();
    await expect.element(staleMark()).not.toBeInTheDocument();
  });
});

describe("シートか図の全画面が開いているあいだ", () => {
  const WORD = "ゴロー";
  // name を省けるのは、図の全画面（PhotoSwipe）の dialog には accessible name が無いため。
  const sheet = (name?: string) =>
    name === undefined
      ? page.getByRole("dialog")
      : page.getByRole("dialog", { name });
  it.each([
    {
      what: "⋯ のシート",
      open: async () => {
        await userEvent.click(moreButton());
        await expect.element(sheet("見る範囲")).toBeVisible();
      },
      close: async () => {
        await userEvent.keyboard("{Escape}");
        await expect.element(sheet("見る範囲")).not.toBeInTheDocument();
      },
    },
    {
      what: "用語集のシート",
      open: async () => {
        await userEvent.click(page.getByRole("button", { name: WORD }));
        await expect.element(sheet(WORD)).toBeVisible();
      },
      close: async () => {
        await userEvent.keyboard("{Escape}");
        await expect.element(sheet(WORD)).not.toBeInTheDocument();
      },
    },
    {
      what: "図の全画面",
      open: async () => {
        await userEvent.click(page.getByRole("button", { name: "図を拡大" }));
        await expect.element(sheet()).toBeVisible();
      },
      // PhotoSwipe の close は開く途中（isOpening）では何もしないので、閉じるまで押し直す。
      close: () =>
        vi.waitFor(
          async () => {
            if (sheet().query() !== null) {
              await userEvent.click(
                sheet().getByRole("button", { name: "Close" }),
              );
            }
            expect(sheet().query()).toBeNull();
          },
          { timeout: 10_000 },
        ),
    },
  ])(
    "$what が開いているあいだは、画面に戻っても一覧を読み直さず、閉じて戻ると読み直す",
    async ({ open, close }) => {
      const parts = [
        { part: "text" as const, body: bodyOf("action", 9) },
        { part: "text" as const, body: `用語は ${WORD} です。` },
        { part: "mermaid" as const, body: "graph TD\n  A --> B" },
      ];
      fakeState.server = newServer({
        actions: [action(9, { cards: [card("action", 9, parts)] })],
        sessions: [sessionRow(HOME)],
        terms: [term(1, WORD, "説明")],
      });
      await openScreen();
      addTwoOnServer();
      await open();
      returnToPage();
      // refetch が起きていれば確かめる前に render されるよう、続けて close を待ってから、shown(11) が無いことを見る。
      await close();
      expect(shown(11).query()).toBeNull();
      // PhotoSwipe の dialog が DOM から消えた後に setHold("zoom", false) が呼ばれるので、returnToPage を繰り返す。
      await vi.waitFor(() => {
        returnToPage();
        expect(shown(11).query()).not.toBeNull();
      });
    },
  );
});

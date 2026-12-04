// FileSheet が開いているあいだ、その外は accessibility tree から外れるので、本文のリンクは FileSheet を閉じてから探す。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import { action, card } from "./gateway-seed";
import { openScreen } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const PATH = "/Users/me/app/src/a b.ts";
const link = () => page.getByRole("link", { name: "a.ts の 12 行" });
const ways = () => page.getByRole("button", { name: "開き方を選ぶ" });
// Drawer.Title が名前になるので、シートの名前はファイルの名前と行の番号。
const sheet = () => page.getByRole("dialog", { name: "a b.ts:12" });
const option = (name: string) => sheet().getByRole("link", { name });
const way = (name: string) => sheet().getByRole("button", { name });
const revealedNote = () =>
  page.getByRole("status").getByText("フォルダで表示しました");
const notFound = () =>
  sheet().getByText("このパスにファイルが見つかりませんでした");

const seed = (place: string) => {
  fakeState.server = newServer({
    actions: [
      action(1, {
        cards: [
          card("action", 1, [
            {
              part: "text",
              body: `[a.ts の 12 行](${encodeURI(PATH)}:12) を直す。`,
            },
          ]),
        ],
      }),
    ],
  });
  fakeState.server.place = place;
};

const setMeta = (name: string, content: string | null) => {
  document.querySelector(`meta[name="${CSS.escape(name)}"]`)?.remove();
  if (content === null) {
    return;
  }
  const meta = document.createElement("meta");
  meta.name = name;
  meta.content = content;
  document.head.append(meta);
};
const setOpener = (os: string | null) => {
  setMeta("file-opener", os);
};

async function closeSheet() {
  await vi.waitFor(async () => {
    await userEvent.keyboard("{Escape}");
    expect(sheet().query()).toBeNull();
  });
}

beforeEach(() => {
  localStorage.clear();
  setOpener(null);
  setMeta("on-user-computer", null);
  seed("local");
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  localStorage.clear();
  setOpener(null);
  setMeta("on-user-computer", null);
});

describe("PC で動くセッションのファイルのリンク", () => {
  it("クラウドのセッションでは、絶対パスのリンクに開き方を選ぶ所を出さない", async () => {
    seed("cloud");
    await openScreen("/sessions/s1");
    await expect.element(link()).toBeVisible();
    expect(ways().query()).toBeNull();
  });

  it("サーバーがユーザーの PC で動くときは、place が cloud のセッションでも、開き方を選ぶ所を出す", async () => {
    seed("cloud");
    setMeta("on-user-computer", "true");
    await openScreen("/sessions/s1");
    await expect.element(ways()).toBeVisible();
  });

  it("初めて押すと、エディタを選ぶシートが開き、エディタはその行で開く URL を持つ", async () => {
    await openScreen("/sessions/s1");
    await userEvent.click(link());
    await expect.element(sheet()).toBeVisible();
    await expect.element(sheet().getByText(PATH)).toBeVisible();
    await expect
      .element(option("VS Code"))
      .toHaveAttribute("href", "vscode://file/Users/me/app/src/a%20b.ts:12");
    await expect
      .element(option("Cursor"))
      .toHaveAttribute("href", "cursor://file/Users/me/app/src/a%20b.ts:12");
    expect(way("Finder で表示").query()).toBeNull();
  });

  it("選んだエディタを覚え、次からはリンクがそのエディタの URL になる", async () => {
    await openScreen("/sessions/s1");
    await userEvent.click(ways());
    // 押した先の vscode: の URL をブラウザに開かせないため、リンクの既定の動作を止める。
    const stop = (e: Event) => {
      e.preventDefault();
    };
    document.addEventListener("click", stop);
    await userEvent.click(option("Cursor"));
    document.removeEventListener("click", stop);
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect
      .element(link())
      .toHaveAttribute("href", "cursor://file/Users/me/app/src/a%20b.ts:12");
    await cleanup();
    queryClient.clear();
    await openScreen("/sessions/s1");
    await expect
      .element(link())
      .toHaveAttribute("href", "cursor://file/Users/me/app/src/a%20b.ts:12");
  });

  it.each([
    ["mac", "Finder で表示"],
    ["windows", "エクスプローラーで表示"],
    ["linux", "フォルダを開く"],
  ])(
    "サーバーが %s で動くと、シートに %s と既定のアプリで開くを出す",
    async (os, reveal) => {
      setOpener(os);
      await openScreen("/sessions/s1");
      await userEvent.click(link());
      await expect.element(way(reveal)).toBeVisible();
      await expect.element(way("既定のアプリで開く")).toBeVisible();
    },
  );

  it("フォルダで表示を選ぶとサーバーが開き、次からはリンクを押すだけでサーバーが開く", async () => {
    setOpener("mac");
    await openScreen("/sessions/s1");
    await userEvent.click(link());
    await userEvent.click(way("Finder で表示"));
    await expect.element(sheet()).not.toBeInTheDocument();
    await userEvent.click(link());
    await vi.waitFor(() => {
      expect(fakeState.server.openedFiles).toEqual([
        { path: PATH, how: "reveal" },
        { path: PATH, how: "reveal" },
      ]);
    });
    expect(sheet().query()).toBeNull();
    expect(revealedNote().query()).toBeNull();
  });

  it("既定のアプリで開くを選んでも、サーバーがファイルをフォルダで表示したら、そのことをリンクの横に出す", async () => {
    setOpener("mac");
    await openScreen("/sessions/s1");
    await userEvent.click(link());
    await expect.element(way("既定のアプリで開く")).toBeVisible();
    await userEvent.click(way("既定のアプリで開く"));
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect.element(revealedNote()).toBeVisible();
    expect(fakeState.server.openedFiles).toEqual([{ path: PATH, how: "open" }]);
  });

  it("サーバーにファイルが無いと、シートを開いて、見つからなかったことを出す", async () => {
    setOpener("mac");
    fakeState.server.failingWith.set("postFileOpening", {
      status: 404,
      code: "file_not_found",
    });
    await openScreen("/sessions/s1");
    await userEvent.click(link());
    await userEvent.click(way("既定のアプリで開く"));
    await expect.element(notFound()).toBeVisible();
    await closeSheet();
    await userEvent.click(link());
    await expect.element(notFound()).toBeVisible();
  });

  it("サーバーが開くコマンドを起動できないと、この PC では開けなかったことを出す", async () => {
    setOpener("linux");
    fakeState.server.failingWith.set("postFileOpening", {
      status: 500,
      code: "file_open_failed",
    });
    await openScreen("/sessions/s1");
    await userEvent.click(link());
    await userEvent.click(way("フォルダを開く"));
    await expect
      .element(
        sheet().getByText(
          "この PC では開けませんでした。パスをコピーして開いてください",
        ),
      )
      .toBeVisible();
    await expect.element(way("パスをコピー")).toBeVisible();
  });

  it("パスをコピーすると、行の番号を付けずにパスを写す", async () => {
    const write = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    await openScreen("/sessions/s1");
    await userEvent.click(ways());
    await userEvent.click(way("パスをコピー"));
    await expect
      .element(sheet().getByRole("status"))
      .toHaveTextContent("コピーした");
    expect(write).toHaveBeenCalledWith(PATH);
  });
});

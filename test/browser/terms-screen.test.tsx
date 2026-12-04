// TermSheet が開いているあいだ、その外は accessibility tree から外れるので、本文の TermMark は TermSheet を閉じてから探す。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  deletedTermIds,
  fakeState,
  holdLoad,
  holdWrites,
  newServer,
} from "./gateway-fake";
import { action, card, term } from "./gateway-seed";
import { openScreen, returnToPage } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const WORD = "用語";
const mark = () => page.getByRole("button", { name: WORD, exact: true });
const sheet = () => page.getByRole("dialog", { name: WORD, exact: true });
const items = () => sheet().getByRole("listitem");
const removeButtons = () =>
  sheet().getByRole("button", { name: "消す", exact: true });
const restoreButton = () =>
  sheet().getByRole("button", { name: "戻す", exact: true });

const seed = (terms: ReturnType<typeof term>[]) => {
  fakeState.server = newServer({
    actions: [
      action(1, {
        cards: [
          card("action", 1, [
            { part: "text", body: `この文には${WORD}が入っています。` },
          ]),
        ],
      }),
    ],
    terms,
  });
};

async function openMark() {
  await expect.element(mark()).toBeVisible();
  await userEvent.click(mark());
  await expect.element(sheet()).toBeVisible();
}

// TermSheet にフォーカスが移る前に押した Escape キーは、テストを実行したときに効かなかったので、sheet() が閉じるまで押し直す。
async function closeSheet() {
  await vi.waitFor(async () => {
    await userEvent.keyboard("{Escape}");
    expect(sheet().query()).toBeNull();
  });
}

beforeEach(() => {
  seed([term(1, WORD, "説明1")]);
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("説明の並び", () => {
  it("表示中のセッションの説明、同じリポジトリの別のセッションの説明、ほかのリポジトリの説明の順に並ぶ", async () => {
    // 表示中のセッションの説明に最後の term の id を振るのは、term を id の順に並べるだけの実装では通らないようにするため。
    seed([
      {
        ...term(1, WORD, "ほかのリポジトリの説明"),
        workspace: "x/y",
        session_id: "far",
      },
      { ...term(2, WORD, "同じリポジトリの説明"), session_id: "near" },
      term(3, WORD, "表示中のセッションの説明"),
    ]);
    await openScreen("/sessions/s1");
    await openMark();
    const order = () =>
      items()
        .elements()
        .map((el) =>
          ["表示中のセッション", "同じリポジトリ", "ほかのリポジトリ"].find(
            (w) => el.textContent.includes(w),
          ),
        );
    await expect
      .poll(order)
      .toEqual(["表示中のセッション", "同じリポジトリ", "ほかのリポジトリ"]);
  });
});

describe("消す・戻すが本文の印に届く", () => {
  it("説明が残っているあいだは印が残り、全部消すと、印が消えて文だけが残る", async () => {
    seed([term(1, WORD, "説明1"), term(2, WORD, "説明2")]);
    await openScreen("/sessions/s1");
    await openMark();
    await userEvent.click(removeButtons().first());
    await expect.element(restoreButton()).toBeVisible();
    await closeSheet();
    await expect.element(mark()).toBeVisible();
    await openMark();
    await expect.poll(() => items().elements().length).toBe(1);
    await userEvent.click(removeButtons());
    await expect.element(restoreButton()).toBeVisible();
    await closeSheet();
    await expect.element(mark()).not.toBeInTheDocument();
    await expect
      .element(page.getByText(/この文には用語が入っています。/u))
      .toBeVisible();
  });

  it("消した説明を戻すと、印が戻る", async () => {
    await openScreen("/sessions/s1");
    await openMark();
    await userEvent.click(removeButtons());
    await expect.element(restoreButton()).toBeEnabled();
    await userEvent.click(restoreButton());
    await expect.element(removeButtons()).toBeEnabled();
    await closeSheet();
    await expect.element(mark()).toBeVisible();
  });

  it("消せなかったら、印は残る", async () => {
    await openScreen("/sessions/s1");
    await openMark();
    fakeState.server.failing.add("deleteTermBody");
    await userEvent.click(removeButtons());
    await expect
      .element(page.getByRole("button", { name: "消す。失敗しました" }))
      .toBeVisible();
    await closeSheet();
    await expect.element(mark()).toBeVisible();
  });

  it("戻せなかったら、印は消えたまま", async () => {
    await openScreen("/sessions/s1");
    await openMark();
    await userEvent.click(removeButtons());
    await expect.element(restoreButton()).toBeEnabled();
    fakeState.server.failing.add("restoreTermBody");
    await userEvent.click(restoreButton());
    await expect
      .element(page.getByRole("button", { name: "戻す。失敗しました" }))
      .toBeVisible();
    await closeSheet();
    await expect.element(mark()).not.toBeInTheDocument();
  });

  it("消す操作を送っているあいだにも、印は消える", async () => {
    await openScreen("/sessions/s1");
    await openMark();
    const release = holdWrites(fakeState.server, ["deleteTermBody"]);
    await userEvent.click(removeButtons());
    await expect.element(restoreButton()).toBeDisabled();
    await closeSheet();
    await expect.element(mark()).not.toBeInTheDocument();
    release();
  });

  it("消す前に、読み直し中の古い中身を捨てるので、消した言葉の印が古い中身で戻らない", async () => {
    await openScreen("/sessions/s1");
    // releaseLoad を releaseWrite より先に呼ぶので、returnToPage の refetch は、deleteTermBody の前の terms を返す。
    const releaseLoad = holdLoad(fakeState.server, "s1");
    returnToPage();
    await openMark();
    const releaseWrite = holdWrites(fakeState.server, ["deleteTermBody"]);
    await userEvent.click(removeButtons());
    await expect.element(restoreButton()).toBeDisabled();
    // TermSheet が開いているあいだは本文の TermMark が accessibility tree から外れるので、releaseLoad の前に閉じておく。
    await closeSheet();
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、もう選ばれている「決めること」の tab を押す。
    await userEvent.click(
      page.getByRole("tab", { name: "決めること", exact: true }),
    );
    await expect
      .element(page.getByRole("tab", { name: "決めること", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(mark()).not.toBeInTheDocument();
    releaseWrite();
    await vi.waitFor(() => {
      expect(deletedTermIds(fakeState.server)).toEqual([1]);
    });
  });
});

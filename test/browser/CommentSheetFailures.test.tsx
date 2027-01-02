import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { CommentSheetHost } from "./CommentSheetHost";
import { fakeState, holdWrites, newServer, savedTexts } from "./gateway-fake";
import { action, comment } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const saved = () => savedTexts(fakeState.server, "action", 9);

const box = () => page.getByRole("textbox", { name: "コメント" });
const row = (text: RegExp) => page.getByRole("button", { name: text });
const send = () => page.getByRole("button", { name: "送る" });
const del = () => page.getByRole("button", { name: "このコメントを削除" });
const unsentMark = () =>
  page.getByRole("img", { name: "送れませんでした。押すと送り直す" });
const editMark = () => page.getByRole("img", { name: "保存できませんでした" });
const delMark = () => page.getByRole("img", { name: "削除できませんでした" });
const delFailed = () =>
  page.getByRole("button", { name: "このコメントを削除。失敗しました" });
const borderOf = (l: { element: () => Element }) =>
  getComputedStyle(l.element()).borderColor;
const colorOf = (l: { element: () => Element }) =>
  getComputedStyle(l.element()).color;
const keep = () =>
  page.getByRole("button", { name: /^書きかけを定型文にする/u });
const keepMark = () =>
  page.getByRole("img", { name: "定型文を保存できませんでした" });
const overMark = () =>
  page.getByRole("img", { name: "コメントの上限を超えています" });

async function openSheet() {
  await render(
    <QueryClientProvider client={queryClient}>
      <CommentSheetHost />
    </QueryClientProvider>,
  );
  await expect.element(box()).toBeVisible();
}

async function editAndSend(text: string) {
  await userEvent.click(row(/元のコメント/u));
  await userEvent.fill(box(), text);
  await userEvent.click(send());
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

describe("コメントのシートの失敗と上限", () => {
  it("送る・直す・消すが API を通らない例外で失敗したら、console.error に残し、API を通った失敗では残さない", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {
      // テストは error の spy の呼ばれた回数と引数だけを見るので、中身は空にする。
    });
    try {
      await openSheet();
      fakeState.server.failing.add("postComment");
      await userEvent.fill(box(), "API の失敗");
      await userEvent.click(send());
      await expect.element(unsentMark()).toBeVisible();
      expect(error).not.toHaveBeenCalled();
      fakeState.server.failing.delete("postComment");
      fakeState.server.crashing.add("postComment");
      await userEvent.fill(box(), "例外");
      await userEvent.click(send());
      await expect.element(row(/例外/u)).toBeVisible();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith("unexpected error", expect.any(Error));
    } finally {
      error.mockRestore();
    }
  });

  it("作るのが API を通らない例外で失敗したら、失敗の印を出し、console.error に残す", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {
      // テストは error の spy の呼ばれた回数と引数だけを見るので、中身は空にする。
    });
    try {
      await openSheet();
      fakeState.server.crashing.add("postCommentTemplate");
      await userEvent.fill(box(), "新しい定型文");
      await userEvent.click(keep());
      await expect.element(keepMark()).toBeVisible();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith("unexpected error", expect.any(Error));
    } finally {
      error.mockRestore();
    }
  });

  it("足す保存に失敗すると、送れなかったコメントが一覧の末尾に赤い印付きで残り、入力欄とボタンには印が出ない", async () => {
    await openSheet();
    fakeState.server.failing.add("postComment");
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await expect.element(unsentMark()).toBeVisible();
    await expect.element(row(/新しいコメント/u)).toBeVisible();
    await expect.element(box()).toHaveValue("");
    await expect.element(send().getByRole("img")).not.toBeInTheDocument();
    expect(saved()).toEqual(["元のコメント"]);
    const rows = page.getByRole("button", { name: /コメント/u }).elements();
    expect(
      rows.findIndex((e) => e.textContent.includes("新しいコメント")),
    ).toBe(rows.findIndex((e) => e.textContent.includes("元のコメント")) + 1);
    expect(borderOf(row(/新しいコメント/u))).toBe(colorOf(unsentMark()));
    expect(borderOf(row(/元のコメント/u))).not.toBe(colorOf(unsentMark()));
  });

  it("送れなかったコメントを押すと、同じ宛先へ送り直され、成功すると普通のコメントになる", async () => {
    await openSheet();
    fakeState.server.failing.add("postComment");
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await expect.element(unsentMark()).toBeVisible();
    fakeState.server.failing.delete("postComment");
    await userEvent.click(unsentMark());
    await expect.element(unsentMark()).not.toBeInTheDocument();
    await vi.waitFor(() => {
      expect(saved()).toEqual(["元のコメント", "新しいコメント"]);
    });
    await expect.element(row(/新しいコメント/u)).toBeVisible();
  });

  it("送り直しがまた失敗すると、送れなかったコメントのまま残る", async () => {
    await openSheet();
    fakeState.server.failing.add("postComment");
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await userEvent.click(unsentMark());
    await expect.element(unsentMark()).toBeVisible();
    expect(saved()).toEqual(["元のコメント"]);
  });

  it("送れなかったコメントが複数あるとき、送り直しても送った順に並ぶ", async () => {
    await openSheet();
    fakeState.server.failing.add("postComment");
    await userEvent.fill(box(), "一つ目");
    await userEvent.click(send());
    await userEvent.fill(box(), "二つ目");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(
        page.getByRole("img", { name: /送れませんでした/u }).elements(),
      ).toHaveLength(2);
    });
    await userEvent.click(row(/一つ目/u));
    const order = () =>
      page
        .getByRole("button", { name: /つ目/u })
        .elements()
        .map((e) => e.textContent);
    await vi.waitFor(() => {
      expect(order()).toEqual([
        expect.stringContaining("一つ目"),
        expect.stringContaining("二つ目"),
      ]);
    });
  });

  it("直す保存に失敗すると、そのコメントの行に印が付き、直した文が入力欄に戻り、直す状態のまま。送り直して成功すると印が消える", async () => {
    await openSheet();
    fakeState.server.failing.add("patchComment");
    await editAndSend("直したコメント");
    await expect.element(editMark()).toBeVisible();
    await expect.element(box()).toHaveValue("直したコメント");
    await expect.element(del()).toBeVisible();
    expect(saved()).toEqual(["元のコメント"]);
    expect(borderOf(row(/元のコメント/u))).toBe(colorOf(editMark()));
    fakeState.server.failing.delete("patchComment");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(saved()).toEqual(["直したコメント"]);
    });
    await expect.element(editMark()).not.toBeInTheDocument();
  });

  it("直す保存に失敗したとき、入力欄に別の文が入っていたら、その文を上書きしない。印は付く", async () => {
    await openSheet();
    const release = holdWrites(fakeState.server);
    fakeState.server.failing.add("patchComment");
    await editAndSend("直したコメント");
    await userEvent.fill(box(), "あとから打った文");
    release();
    await expect.element(editMark()).toBeVisible();
    await expect.element(box()).toHaveValue("あとから打った文");
  });

  it("直したコメントの保存で、上限を超えると、送れない", async () => {
    await openSheet();
    await userEvent.click(row(/元のコメント/u));
    await userEvent.fill(box(), "あ".repeat(2001));
    await expect.element(overMark()).toBeVisible();
    await expect.element(send()).toBeDisabled();
    expect(saved()).toEqual(["元のコメント"]);
  });

  it("削除に失敗すると、コメントが一覧に残り、直す状態のまま、ゴミ箱のボタンに失敗の印が出て、ボタンの名前も変わる。もう一度消して成功すると、印が消える", async () => {
    await openSheet();
    await userEvent.click(row(/元のコメント/u));
    fakeState.server.failing.add("deleteComment");
    await userEvent.click(del());
    await expect.element(delMark()).toBeVisible();
    await expect.element(row(/元のコメント/u)).toBeVisible();
    await expect.element(delFailed()).toBeVisible();
    expect(saved()).toEqual(["元のコメント"]);
    fakeState.server.failing.delete("deleteComment");
    await userEvent.click(delFailed());
    await vi.waitFor(() => {
      expect(saved()).toEqual([]);
    });
    await expect.element(delMark()).not.toBeInTheDocument();
  });

  it("削除の失敗の印は、失敗したコメントごとに持つ。別のコメントを直す状態にすると、そのコメントのゴミ箱には印が出ない", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          chain_comments: [
            comment(500, 9, "一つ目"),
            comment(501, 9, "二つ目"),
          ],
        }),
      ],
    });
    await openSheet();
    await userEvent.click(row(/一つ目/u));
    fakeState.server.failing.add("deleteComment");
    await userEvent.click(del());
    await expect.element(delMark()).toBeVisible();
    await userEvent.click(row(/二つ目/u));
    await expect.element(delMark()).not.toBeInTheDocument();
    await userEvent.click(row(/一つ目/u));
    await expect.element(delMark()).toBeVisible();
  });

  it("送れなかったコメントは、閉じて開き直すと消えている（ブラウザには保存しない）", async () => {
    await openSheet();
    fakeState.server.failing.add("postComment");
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await expect.element(unsentMark()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "開く" }));
    await expect.element(box()).toBeVisible();
    await expect.element(unsentMark()).not.toBeInTheDocument();
    await expect.element(row(/新しいコメント/u)).not.toBeInTheDocument();
  });

  describe("送るの失敗と、入力欄", () => {
    it("送った時点で入力欄は空になり、失敗しても書きかけは戻らない", async () => {
      await openSheet();
      const release = holdWrites(fakeState.server);
      fakeState.server.failing.add("postComment");
      await userEvent.fill(box(), "新しいコメント");
      await userEvent.click(send());
      await expect.element(box()).toHaveValue("");
      release();
      await expect.element(unsentMark()).toBeVisible();
      await expect.element(box()).toHaveValue("");
    });

    it("通信のあいだに次の文を打ち始めていたら、その文はそのまま。送れなかったコメントは一覧に残る", async () => {
      await openSheet();
      const release = holdWrites(fakeState.server);
      fakeState.server.failing.add("postComment");
      await userEvent.fill(box(), "送る文");
      await userEvent.click(send());
      await userEvent.fill(box(), "あとから打った文");
      release();
      await expect.element(unsentMark()).toBeVisible();
      await expect.element(box()).toHaveValue("あとから打った文");
    });
  });

  describe("コメントの上限", () => {
    it("上限ちょうどなら、印が出ず、送れる", async () => {
      await openSheet();
      await userEvent.fill(box(), "あ".repeat(2000));
      await expect.element(overMark()).not.toBeInTheDocument();
      await expect.element(send()).toBeEnabled();
    });

    it("上限を超えると、入力欄の枠が赤くなり、右下に印が出て、送れない。減らすと戻る", async () => {
      await openSheet();
      await userEvent.fill(box(), "あ".repeat(2001));
      await expect.element(overMark()).toBeVisible();
      await expect.element(send()).toBeDisabled();
      expect(borderOf(box())).toBe(colorOf(overMark()));
      await userEvent.fill(box(), "あ".repeat(2000));
      await expect.element(overMark()).not.toBeInTheDocument();
      await expect.element(send()).toBeEnabled();
    });

    it("上限は、送る文（前後の空白を除いたもの）の長さで見る", async () => {
      await openSheet();
      await userEvent.fill(box(), `  ${"あ".repeat(2000)}  `);
      await expect.element(overMark()).not.toBeInTheDocument();
      await expect.element(send()).toBeEnabled();
    });

    it("上限を超えた入力欄は、読み上げに無効と伝わる", async () => {
      await openSheet();
      await userEvent.fill(box(), "あ".repeat(2001));
      await expect.element(box()).toHaveAttribute("aria-invalid", "true");
      await userEvent.fill(box(), "あ");
      await expect.element(box()).not.toHaveAttribute("aria-invalid");
    });

    it("上限は、コードポイントで数える（絵文字 1 つは 1 字）", async () => {
      await openSheet();
      await userEvent.fill(box(), "😀".repeat(2000));
      await expect.element(overMark()).not.toBeInTheDocument();
    });
  });
});

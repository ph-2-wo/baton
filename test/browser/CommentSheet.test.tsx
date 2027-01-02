import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import type { CommentTarget } from "../../apps/ui/client/src/CommentSheet";
import { queryClient } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { CommentSheetHost } from "./CommentSheetHost";
import { fakeState, holdWrites, newServer, savedTexts } from "./gateway-fake";
import { action, comment, request } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const saved = () => savedTexts(fakeState.server, "action", 9);

const box = () => page.getByRole("textbox", { name: "コメント" });
const row = (text: RegExp) => page.getByRole("button", { name: text });
const send = () => page.getByRole("button", { name: "送る" });
const clear = () => page.getByRole("button", { name: "入力欄を空にする" });
const del = () => page.getByRole("button", { name: "このコメントを削除" });
const unsentMark = () =>
  page.getByRole("img", { name: "送れませんでした。押すと送り直す" });
const editMark = () => page.getByRole("img", { name: "保存できませんでした" });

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

describe("コメントのシート", () => {
  it("コメントを押すと直す状態になり、もう一度押すと戻る", async () => {
    await openSheet();
    await expect.element(del()).not.toBeInTheDocument();
    await userEvent.click(row(/元のコメント/u));
    await expect.element(box()).toHaveValue("元のコメント");
    await expect.element(del()).toBeVisible();
    await userEvent.click(row(/元のコメント/u));
    await expect.element(box()).toHaveValue("");
    await expect.element(del()).not.toBeInTheDocument();
  });

  it("文を打って送ると、コメントが保存されて一覧に出て、入力欄が空になる", async () => {
    await openSheet();
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(saved()).toEqual(["元のコメント", "新しいコメント"]);
    });
    await expect.element(row(/新しいコメント/u)).toBeVisible();
    await expect.element(box()).toHaveValue("");
  });

  it("空白だけの文は、送るを押しても保存されない", async () => {
    await openSheet();
    await userEvent.fill(box(), " ".repeat(3));
    await userEvent.click(send());
    await userEvent.fill(box(), "新しいコメント");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(saved()).toEqual(["元のコメント", "新しいコメント"]);
    });
  });

  it("コメントを直して送ると、保存された文が変わり、入力欄が空になる", async () => {
    await openSheet();
    await editAndSend("直したコメント");
    await vi.waitFor(() => {
      expect(saved()).toEqual(["直したコメント"]);
    });
    await expect.element(row(/直したコメント/u)).toBeVisible();
    await expect.element(box()).toHaveValue("");
  });

  it("直す状態で削除を押すと、コメントが保存先と一覧から消え、消した文は入力欄に残る", async () => {
    await openSheet();
    await userEvent.click(row(/元のコメント/u));
    await userEvent.click(del());
    await vi.waitFor(() => {
      expect(saved()).toEqual([]);
    });
    await expect.element(row(/元のコメント/u)).not.toBeInTheDocument();
    await expect.element(del()).not.toBeInTheDocument();
    await expect.element(box()).toHaveValue("元のコメント");
  });

  it("直す状態と失敗の印が出たまま閉じて開き直すと、どちらも消えている", async () => {
    await openSheet();
    fakeState.server.failing.add("patchComment");
    await editAndSend("直したコメント");
    await expect.element(editMark()).toBeVisible();
    await expect.element(del()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(box()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "開く" }));
    await expect.element(box()).toBeVisible();
    await expect.element(editMark()).not.toBeInTheDocument();
    await expect.element(del()).not.toBeInTheDocument();
  });

  it("閉じる操作をすると、シートが閉じる", async () => {
    await openSheet();
    await userEvent.keyboard("{Escape}");
    await expect.element(box()).not.toBeInTheDocument();
  });
});

describe("コメントのシートの宛先と一覧", () => {
  const CARD = 901;
  const cardTarget: CommentTarget = {
    ref: { kind: "action", seq: 9 },
    cardId: CARD,
    title: "A9 見出しA",
    cards: { [CARD]: "見出しA" },
  };
  const onCard = (id: number, text: string) => ({
    ...comment(id, 9, text),
    card_id: CARD,
  });
  const openSheetFor = async (target: CommentTarget) => {
    await render(
      <QueryClientProvider client={queryClient}>
        <CommentSheetHost target={target} />
      </QueryClientProvider>,
    );
    await expect.element(box()).toBeVisible();
  };

  it("シートの上に、宛先の名前を出す", async () => {
    await openSheetFor(cardTarget);
    await expect
      .element(page.getByText("A9 見出しA", { exact: true }))
      .toBeVisible();
  });

  it("宛先がカードなら、書いたコメントはそのカードに保存される", async () => {
    await openSheetFor(cardTarget);
    await userEvent.fill(box(), "カードへのコメント");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(
        fakeState.server.actions.flatMap((a) =>
          a.chain_comments.map((c) => [c.card_id, c.text]),
        ),
      ).toEqual([
        [null, "元のコメント"],
        [CARD, "カードへのコメント"],
      ]);
    });
  });

  it("宛先がお願いなら、一覧はそのお願いのコメントで、書いたコメントはそのお願いに保存される", async () => {
    fakeState.server = newServer({
      actions: [action(9)],
      requests: [
        request(5, { chain_comments: [comment(700, 5, "お願いのコメント")] }),
      ],
    });
    await openSheetFor({
      ref: { kind: "request", seq: 5 },
      cardId: null,
      title: "R5 Request 5",
      cards: {},
    });
    await expect.element(row(/お願いのコメント/u)).toBeVisible();
    await expect.element(row(/元のコメント/u)).not.toBeInTheDocument();
    await userEvent.fill(box(), "お願いへの新しいコメント");
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "request", 5)).toEqual([
        "お願いのコメント",
        "お願いへの新しいコメント",
      ]);
    });
  });

  it("カードへのコメントの行には、そのカードの名前を出し、全体へのコメントの行には出さない", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          chain_comments: [
            comment(500, 9, "元のコメント"),
            onCard(501, "カードの件"),
          ],
        }),
      ],
    });
    await openSheetFor(cardTarget);
    await expect.element(row(/見出しA.*カードの件/u)).toBeVisible();
    await expect.element(row(/見出しA.*元のコメント/u)).not.toBeInTheDocument();
  });

  it("直したコメントの行には編集済みの鉛筆を出し、直していないコメントの行には出さない", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          chain_comments: [
            comment(500, 9, "元のコメント"),
            {
              ...comment(501, 9, "直した件"),
              updated_at: "2026-11-16T10:30:00Z",
            },
          ],
        }),
      ],
    });
    await openSheet();
    const edited = (text: RegExp) =>
      row(text).getByRole("img", { name: "編集済み" });
    await expect.element(edited(/直した件/u)).toBeVisible();
    await expect.element(edited(/元のコメント/u)).not.toBeInTheDocument();
  });

  it("コメントが一覧に収まらないとき、コメントを足すと、足したコメントが見える所までスクロールされる", async () => {
    const many = Array.from({ length: 30 }, (_, k) =>
      comment(800 + k, 9, `第${String(k + 1)}のコメント`),
    );
    fakeState.server = newServer({
      actions: [action(9, { chain_comments: many })],
    });
    await openSheet();
    await userEvent.fill(box(), "足したコメント");
    await userEvent.click(send());
    await expect.element(row(/足したコメント/u)).toBeInViewport({ ratio: 0.5 });
    await expect.element(row(/第1のコメント/u)).not.toBeInViewport();
  });

  it("コメントを押して直す状態にすると、入力欄にフォーカスが移る", async () => {
    await openSheet();
    await userEvent.click(row(/元のコメント/u));
    await expect.element(box()).toHaveFocus();
  });

  // 見えないことを not.toBeInTheDocument で確かめるのは、隠れた要素が、role と accessible name でも文字でも探せなくなるため。
  // ボタンには hidden 属性が付いて accessibility tree から外れ、失敗の文言は空文字列になる。
  describe("入力欄を空にするボタン", () => {
    it("入力欄に文字があるときだけ出る", async () => {
      await openSheet();
      await expect.element(clear()).not.toBeInTheDocument();
      await userEvent.fill(box(), "書きかけ");
      await expect.element(clear()).toBeVisible();
      await userEvent.fill(box(), "");
      await expect.element(clear()).not.toBeInTheDocument();
    });

    it("押せる大きさは 44px 四方", async () => {
      await openSheet();
      await userEvent.fill(box(), "書きかけ");
      const { width, height } = clear().element().getBoundingClientRect();
      expect({ width, height }).toEqual({ width: 44, height: 44 });
    });

    it("押すと入力欄が空になり、入力欄にフォーカスが残る。保存はされない", async () => {
      await openSheet();
      await userEvent.fill(box(), "書きかけ");
      await userEvent.click(clear());
      await expect.element(box()).toHaveValue("");
      await expect.element(box()).toHaveFocus();
      await expect.element(clear()).not.toBeInTheDocument();
      expect(saved()).toEqual(["元のコメント"]);
    });

    it("押しても、送れなかったコメントは消えない", async () => {
      await openSheet();
      fakeState.server.failing.add("postComment");
      await userEvent.fill(box(), "新しいコメント");
      await userEvent.click(send());
      await userEvent.fill(box(), "次の文");
      await userEvent.click(clear());
      await expect.element(unsentMark()).toBeVisible();
    });

    it("コメントを直している状態で押すと、中身だけが空になり、直す状態（選んだコメントの強調・削除ボタン）は残る", async () => {
      await openSheet();
      await userEvent.click(row(/元のコメント/u));
      await userEvent.click(clear());
      await expect.element(box()).toHaveValue("");
      await expect.element(row(/元のコメント/u)).toHaveClass("ed");
      await expect.element(del()).toBeVisible();
    });

    it("コメントを直している状態で押して空のまま送るでは、何も保存されない", async () => {
      await openSheet();
      await userEvent.click(row(/元のコメント/u));
      await userEvent.click(clear());
      await userEvent.click(send());
      await expect.element(row(/元のコメント/u)).toHaveClass("ed");
      expect(saved()).toEqual(["元のコメント"]);
    });
  });

  describe("送っている途中", () => {
    const sendAndHold = async () => {
      await openSheet();
      const release = holdWrites(fakeState.server);
      await userEvent.fill(box(), "送っている途中のコメント");
      await userEvent.click(send());
      await expect.element(row(/送っている途中のコメント/u)).toBeVisible();
      return release;
    };

    it("送るのボタンは押せず、保存が終わると押せる", async () => {
      const release = await sendAndHold();
      await expect.element(send()).toBeDisabled();
      release();
      await expect.element(send()).toBeEnabled();
      await vi.waitFor(() => {
        expect(saved()).toEqual(["元のコメント", "送っている途中のコメント"]);
      });
    });

    it("送っている途中のコメントの行を押しても、直す状態にならない", async () => {
      const release = await sendAndHold();
      await userEvent.click(row(/送っている途中のコメント/u));
      await expect.element(box()).toHaveValue("");
      await expect.element(del()).not.toBeInTheDocument();
      release();
      await vi.waitFor(() => {
        expect(saved()).toEqual(["元のコメント", "送っている途中のコメント"]);
      });
    });
  });
});

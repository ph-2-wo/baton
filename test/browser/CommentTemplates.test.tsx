import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import {
  COMMENT_MAX_LENGTH,
  COMMENT_TEMPLATE_MAX_COUNT,
  COMMENT_TEMPLATE_MAX_LENGTH,
} from "../../shared/model/limits";
import { queryClient } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { CommentSheetHost } from "./CommentSheetHost";
import {
  fakeState,
  holdWrites,
  newServer,
  savedTemplates,
  savedTexts,
} from "./gateway-fake";
import { action, comment } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const box = () => page.getByRole("textbox", { name: "コメント" });
const tpl = (body: string) =>
  page.getByRole("button", { name: body, exact: true });
const pencil = () => page.getByRole("button", { name: "定型文を編集" });
// keep を前方一致で探すのは、keep の書き込みが失敗すると、accessible name の後ろに commentActions.withFailure が足されるため。
const keep = () =>
  page.getByRole("button", { name: /^書きかけを定型文にする/u });
const save = () => page.getByRole("button", { name: "定型文を保存" });
const del = () => page.getByRole("button", { name: "この定型文を削除" });
const clear = () => page.getByRole("button", { name: "入力欄を空にする" });
const send = () => page.getByRole("button", { name: "送る" });
// tplOf が body をエスケープして前方一致で探すのは、FailMark が付くと、accessible name の後ろに FailMark の label が足されるため。
const escapeRegExp = (s: string) =>
  s.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const tplOf = (body: string) =>
  page.getByRole("button", { name: new RegExp(`^${escapeRegExp(body)}`, "u") });
const saveMark = () => page.getByRole("img", { name: "保存できませんでした" });
const deleteMark = () =>
  page.getByRole("img", { name: "削除できませんでした" });
const anyMark = () =>
  page.getByRole("img", { name: /^(保存|削除)できませんでした$/u });
const borderOf = (l: { element: () => Element }) =>
  getComputedStyle(l.element()).borderColor;
const colorOf = (l: { element: () => Element }) =>
  getComputedStyle(l.element()).color;
const keepMark = () =>
  page.getByRole("img", { name: "定型文を保存できませんでした" });

const FIRST = "厳密な言葉で説明して";
const SECOND = "前提から書いて";

async function openSheet() {
  await render(
    <QueryClientProvider client={queryClient}>
      <CommentSheetHost />
    </QueryClientProvider>,
  );
  await expect.element(box()).toBeVisible();
}

const placeCaret = (at: number) => {
  (box().element() as HTMLTextAreaElement).setSelectionRange(at, at);
};

const seedTemplates = (...bodies: string[]) => {
  fakeState.server = newServer({
    actions: [action(9, { chain_comments: [comment(500, 9, "元のコメント")] })],
    commentTemplates: bodies.map((body, i) => ({ id: 100 + i, body })),
  });
};

beforeEach(() => {
  seedTemplates(FIRST, SECOND);
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("定型文を使う", () => {
  it("定型文を押すと、書きかけのカーソルの位置に本文が入る", async () => {
    await openSheet();
    await userEvent.fill(box(), "前後");
    placeCaret(1);
    await userEvent.click(tpl(FIRST));
    await expect.element(box()).toHaveValue(`前${FIRST}後`);
  });

  it("書きかけが空でも、定型文を押すと本文が入り、続けて押すと後ろに足される", async () => {
    await openSheet();
    await userEvent.click(tpl(FIRST));
    await userEvent.click(tpl(SECOND));
    await expect.element(box()).toHaveValue(`${FIRST}${SECOND}`);
  });

  it("定型文が 1 つも無いと、定型文の列も編集のボタンも出ない", async () => {
    seedTemplates();
    await openSheet();
    await expect.element(pencil()).not.toBeInTheDocument();
  });
});

describe("書きかけを定型文にする", () => {
  it("書きかけが空のあいだは押せない", async () => {
    await openSheet();
    await expect.element(keep()).toBeDisabled();
    await userEvent.fill(box(), " ".repeat(3));
    await expect.element(keep()).toBeDisabled();
  });

  it("定型文が上限の個数あるあいだは、書きかけがあっても押せず、1 つ消すと押せる", async () => {
    seedTemplates(
      ...Array.from(
        { length: COMMENT_TEMPLATE_MAX_COUNT },
        (_, i) => `定型文${String(i)}`,
      ),
    );
    await openSheet();
    await userEvent.fill(box(), "あふれる定型文");
    await expect.element(keep()).toBeDisabled();
    await userEvent.click(pencil());
    await userEvent.click(tpl("定型文0"));
    await userEvent.click(del());
    await userEvent.click(pencil());
    await userEvent.fill(box(), "入る定型文");
    await expect.element(keep()).toBeEnabled();
  });

  it("押すと、保存されて列の最後に出る。書きかけは入力欄に残る", async () => {
    await openSheet();
    await userEvent.fill(box(), "新しい定型文");
    await userEvent.click(keep());
    await expect.element(tpl("新しい定型文")).toBeVisible();
    expect(savedTemplates(fakeState.server)).toEqual([
      FIRST,
      SECOND,
      "新しい定型文",
    ]);
    await expect.element(box()).toHaveValue("新しい定型文");
  });

  it("作るのに失敗すると、しおりのボタンに失敗の印が出て、保存されず、列にも出ない。次に作れると印が消える", async () => {
    await openSheet();
    fakeState.server.failing.add("postCommentTemplate");
    await userEvent.fill(box(), "新しい定型文");
    await userEvent.click(keep());
    await expect.element(keepMark()).toBeVisible();
    await expect.element(tpl("新しい定型文")).not.toBeInTheDocument();
    expect(savedTemplates(fakeState.server)).toEqual([FIRST, SECOND]);
    fakeState.server.failing.delete("postCommentTemplate");
    await userEvent.click(keep());
    await expect.element(tpl("新しい定型文")).toBeVisible();
    await expect.element(keepMark()).not.toBeInTheDocument();
  });

  it("定型文を使って送ったコメントは、書いた文のまま保存される", async () => {
    await openSheet();
    await userEvent.click(tpl(FIRST));
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "action", 9)).toEqual([
        "元のコメント",
        FIRST,
      ]);
    });
  });
});

describe("定型文を直す・消す", () => {
  it("編集に切り替えて定型文を押すと本文が入力欄に入り、保存するとその定型文の本文が変わって入力欄が空になる", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(SECOND));
    await expect.element(box()).toHaveValue(SECOND);
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(tpl("直した定型文")).toBeVisible();
    expect(savedTemplates(fakeState.server)).toEqual([FIRST, "直した定型文"]);
    await expect.element(box()).toHaveValue("");
  });

  it("編集中に定型文を押しても、書きかけには足されない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.click(tpl(SECOND));
    await expect.element(box()).toHaveValue(SECOND);
  });

  it("選んだ定型文をもう一度押すと選びが外れ、入力欄が空になる。何も選んでいないあいだは保存も削除もできない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await expect.element(save()).toBeDisabled();
    await expect.element(del()).not.toBeInTheDocument();
    await userEvent.click(tpl(FIRST));
    await expect.element(del()).toBeVisible();
    await userEvent.click(tpl(FIRST));
    await expect.element(box()).toHaveValue("");
    await expect.element(del()).not.toBeInTheDocument();
  });

  it("入力欄を空にするボタンを押すと、入力欄だけが空になり、フォーカスと選んだ定型文の強調が残り、保存はできず、削除はできる", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.click(clear());
    await expect.element(box()).toHaveValue("");
    await expect.element(box()).toHaveFocus();
    await expect.element(tpl(FIRST)).toHaveAttribute("aria-pressed", "true");
    await expect.element(save()).toBeDisabled();
    await userEvent.click(del());
    await vi.waitFor(() => {
      expect(savedTemplates(fakeState.server)).toEqual([SECOND]);
    });
  });

  it("入力欄を空にするボタンを押しても、定型文の作るの失敗の印は消えない", async () => {
    await openSheet();
    fakeState.server.failing.add("postCommentTemplate");
    await userEvent.fill(box(), "書きかけ");
    await userEvent.click(keep());
    await expect.element(keepMark()).toBeVisible();
    await userEvent.click(clear());
    await expect.element(keepMark()).toBeVisible();
  });

  it("本文を空にすると、保存できない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.fill(box(), "  ");
    await expect.element(save()).toBeDisabled();
  });

  it("削除を押すと、保存先と列から消え、入力欄が空になる", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.click(del());
    await expect.element(tpl(FIRST)).not.toBeInTheDocument();
    expect(savedTemplates(fakeState.server)).toEqual([SECOND]);
    await expect.element(box()).toHaveValue("");
  });

  it("保存に失敗すると、その定型文のボタンに失敗の印が出て、保存された本文は変わらず、入力欄の文と選びが残る。もう一度保存して成功すると印が消える", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    fakeState.server.failing.add("patchCommentTemplate");
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(saveMark()).toBeVisible();
    await expect.element(box()).toHaveValue("直した定型文");
    await expect.element(del()).toBeVisible();
    await expect.element(tplOf(FIRST)).toBeVisible();
    expect(savedTemplates(fakeState.server)).toEqual([FIRST, SECOND]);
    fakeState.server.failing.delete("patchCommentTemplate");
    await userEvent.click(save());
    await expect.element(tpl("直した定型文")).toBeVisible();
    await expect.element(anyMark()).not.toBeInTheDocument();
  });

  it("削除に失敗すると、その定型文のボタンに失敗の印が出て、定型文が列に残り、入力欄の文と選びが残る。もう一度削除して成功すると、定型文と印が消える", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    fakeState.server.failing.add("deleteCommentTemplate");
    await userEvent.click(del());
    await expect.element(deleteMark()).toBeVisible();
    await expect.element(tplOf(FIRST)).toBeVisible();
    await expect.element(box()).toHaveValue(FIRST);
    await expect.element(del()).toBeVisible();
    expect(savedTemplates(fakeState.server)).toEqual([FIRST, SECOND]);
    fakeState.server.failing.delete("deleteCommentTemplate");
    await userEvent.click(del());
    await expect.element(tplOf(FIRST)).not.toBeInTheDocument();
    await expect.element(anyMark()).not.toBeInTheDocument();
  });

  it("印は、同じ定型文への同じ操作が成功したときだけ消える。削除の失敗の印は、保存の成功では消えない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    fakeState.server.failing.add("deleteCommentTemplate");
    await userEvent.click(del());
    await expect.element(deleteMark()).toBeVisible();
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(tplOf("直した定型文")).toBeVisible();
    await expect.element(deleteMark()).toBeVisible();
  });

  it("失敗の印が付いた定型文を選んでいないとき、ボタンの枠が印と同じ赤になる。選んでいるときは、枠は透明のまま outline が赤になる", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    fakeState.server.failing.add("patchCommentTemplate");
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(saveMark()).toBeVisible();
    const selected = getComputedStyle(tplOf(FIRST).element());
    expect(selected.outlineColor).toBe(colorOf(saveMark()));
    expect(selected.borderColor).not.toBe(colorOf(saveMark()));
    await userEvent.click(pencil());
    expect(borderOf(tplOf(FIRST))).toBe(colorOf(saveMark()));
  });

  it("本文が長い定型文でも、失敗の印は、ボタンの中に収まって見える", async () => {
    const long = "あ".repeat(100);
    seedTemplates(long, SECOND);
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(long));
    fakeState.server.failing.add("deleteCommentTemplate");
    await userEvent.click(del());
    await expect.element(deleteMark()).toBeVisible();
    const button = tplOf(long).element().getBoundingClientRect();
    const mark = deleteMark().element().getBoundingClientRect();
    expect(mark.right).toBeLessThanOrEqual(button.right);
    expect(mark.left).toBeGreaterThanOrEqual(button.left);
  });
});

describe("編集のあいだの書きかけ", () => {
  it("編集に切り替えると書きかけを預かって入力欄が空になり、鉛筆でもう一度押すと書きかけが戻る", async () => {
    await openSheet();
    await userEvent.fill(box(), "書きかけのコメント");
    await userEvent.click(pencil());
    await expect.element(box()).toHaveValue("");
    await userEvent.click(tpl(FIRST));
    await userEvent.click(pencil());
    await expect.element(box()).toHaveValue("書きかけのコメント");
    await expect.element(send()).toBeVisible();
  });

  it("編集のままシートを閉じて開き直すと、編集は終わっていて、書きかけが戻っている", async () => {
    await openSheet();
    await userEvent.fill(box(), "書きかけのコメント");
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.keyboard("{Escape}");
    await expect.element(box()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "開く" }));
    await expect.element(box()).toHaveValue("書きかけのコメント");
    await expect.element(send()).toBeVisible();
    await expect.element(save()).not.toBeInTheDocument();
  });
});

describe("コメントを直している途中で編集に入る", () => {
  it("編集を終えると、コメントを直している状態と直している文が戻り、送ると重複せずそのコメントが直る", async () => {
    await openSheet();
    await userEvent.click(page.getByRole("button", { name: /元のコメント/u }));
    await userEvent.fill(box(), "直しかけのコメント");
    await userEvent.click(pencil());
    await expect.element(box()).toHaveValue("");
    await userEvent.click(pencil());
    await expect.element(box()).toHaveValue("直しかけのコメント");
    await expect
      .element(page.getByRole("button", { name: "このコメントを削除" }))
      .toBeVisible();
    await userEvent.click(send());
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "action", 9)).toEqual([
        "直しかけのコメント",
      ]);
    });
  });
});

describe("保存・削除の通信中", () => {
  it("編集の切り替えと定型文の選びは押せず、終わると押せる", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    const release = holdWrites(fakeState.server, ["patchCommentTemplate"]);
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(pencil()).toBeDisabled();
    await expect.element(tpl(SECOND)).toBeDisabled();
    release();
    await expect.element(pencil()).toBeEnabled();
    await expect.element(tpl("直した定型文")).toBeVisible();
  });

  it("通信中にシートを閉じて、そのあと失敗しても、開き直した書きかけに定型文の本文は入らない", async () => {
    await openSheet();
    await userEvent.fill(box(), "書きかけのコメント");
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    const release = holdWrites(fakeState.server, ["deleteCommentTemplate"]);
    fakeState.server.failing.add("deleteCommentTemplate");
    await userEvent.click(del());
    await userEvent.keyboard("{Escape}");
    await expect.element(box()).not.toBeInTheDocument();
    release();
    await userEvent.click(page.getByRole("button", { name: "開く" }));
    await expect.element(box()).toHaveValue("書きかけのコメント");
  });
});

describe("定型文がもう無い（404）", () => {
  const goneOnServer = () => {
    fakeState.server.commentTemplates = [];
  };

  it("削除は、戻さず消えたものとして扱い、失敗の印を出さない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    goneOnServer();
    await userEvent.click(del());
    await expect.element(tpl(FIRST)).not.toBeInTheDocument();
    await expect.element(anyMark()).not.toBeInTheDocument();
    await expect.element(box()).toHaveValue("");
  });

  it("保存は、列から消し、失敗の印を出さない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    goneOnServer();
    await userEvent.fill(box(), "直した定型文");
    await userEvent.click(save());
    await expect.element(tpl(FIRST)).not.toBeInTheDocument();
    await expect.element(tpl("直した定型文")).not.toBeInTheDocument();
    await expect.element(anyMark()).not.toBeInTheDocument();
  });
});

describe("定型文の長さ", () => {
  it("書きかけが上限を超えると、定型文にできず、上限ちょうどならできる", async () => {
    await openSheet();
    await userEvent.fill(box(), "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH + 1));
    await expect.element(keep()).toBeDisabled();
    await userEvent.fill(box(), "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH));
    await expect.element(keep()).toBeEnabled();
  });

  it("定型文を編集しているあいだは、コメントの上限を当てない（超えた印も出ない）", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.fill(box(), "あ".repeat(COMMENT_MAX_LENGTH + 1));
    await expect
      .element(page.getByRole("img", { name: "コメントの上限を超えています" }))
      .not.toBeInTheDocument();
    await expect.element(box()).not.toHaveAttribute("aria-invalid");
  });

  it("直した本文が上限を超えると、保存できない", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    await userEvent.fill(box(), "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH + 1));
    await expect.element(save()).toBeDisabled();
  });

  it("保存に失敗すると、前後の空白を含めた入力欄の文が戻る", async () => {
    await openSheet();
    await userEvent.click(pencil());
    await userEvent.click(tpl(FIRST));
    fakeState.server.failing.add("patchCommentTemplate");
    await userEvent.fill(box(), "  直した  ");
    await userEvent.click(save());
    await expect.element(saveMark()).toBeVisible();
    await expect.element(box()).toHaveValue("  直した  ");
  });

  it("足すとコメントの上限を超えるときも、足せる（超えた印は入力欄に出て、送れない）", async () => {
    await openSheet();
    await userEvent.fill(box(), "あ".repeat(COMMENT_MAX_LENGTH - 1));
    await userEvent.click(tpl(FIRST));
    await expect
      .element(box())
      .toHaveValue("あ".repeat(COMMENT_MAX_LENGTH - 1) + FIRST);
    await expect
      .element(page.getByRole("img", { name: "コメントの上限を超えています" }))
      .toBeVisible();
    await expect.element(send()).toBeDisabled();
  });
});

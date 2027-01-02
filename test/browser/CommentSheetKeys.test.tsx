import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import { COMMENT_MAX_LENGTH } from "../../shared/model/limits";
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

const saved = () => savedTexts(fakeState.server, "action", 9);
const box = () => page.getByRole("textbox", { name: "コメント" });
const button = (name: string) => page.getByRole("button", { name });
const commandEnter = () => userEvent.keyboard("{Meta>}{Enter}{/Meta}");

async function openSheet() {
  await render(
    <QueryClientProvider client={queryClient}>
      <CommentSheetHost />
    </QueryClientProvider>,
  );
  await expect.element(box()).toBeVisible();
}

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9, { chain_comments: [comment(500, 9, "元のコメント")] })],
    commentTemplates: [{ id: 100, body: "元の定型文" }],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("コメントの入力欄のキー", () => {
  it.each(["Meta", "Control"])(
    "%s + Enter で送られ、入力欄は空になり、フォーカスが残る",
    async (modifier) => {
      await openSheet();
      await userEvent.fill(box(), "新しいコメント");
      await userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);
      await vi.waitFor(() => {
        expect(saved()).toEqual(["元のコメント", "新しいコメント"]);
      });
      await expect.element(box()).toHaveValue("");
      await expect.element(box()).toHaveFocus();
    },
  );

  it("Enter だけでは、送られずに改行する", async () => {
    await openSheet();
    await userEvent.fill(box(), "1行目");
    await userEvent.keyboard("{Enter}");
    await expect.element(box()).toHaveValue("1行目\n");
    expect(saved()).toEqual(["元のコメント"]);
  });

  it.each([
    ["日本語の変換中は", { isComposing: true }],
    ["押しっぱなしの2回目からは", { repeat: true }],
  ])("%s、command + return でも送られず、文が残る", async (_, state) => {
    await openSheet();
    await userEvent.fill(box(), "書きかけ");
    box()
      .element()
      .dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          metaKey: true,
          bubbles: true,
          ...state,
        }),
      );
    await expect.element(box()).toHaveValue("書きかけ");
    expect(saved()).toEqual(["元のコメント"]);
  });

  it("上限を超えた文は、command + return を押しても送られずに残る", async () => {
    const long = "あ".repeat(COMMENT_MAX_LENGTH + 1);
    await openSheet();
    await userEvent.fill(box(), long);
    await commandEnter();
    await expect.element(box()).toHaveValue(long);
    expect(saved()).toEqual(["元のコメント"]);
  });

  it("コメントを直しているときは、command + return で、そのコメントの文が変わる", async () => {
    await openSheet();
    await userEvent.click(page.getByRole("button", { name: /元のコメント/u }));
    await userEvent.fill(box(), "直したコメント");
    await commandEnter();
    await vi.waitFor(() => {
      expect(saved()).toEqual(["直したコメント"]);
    });
  });

  it("前のコメントを送っている途中は、command + return を押しても、次の文は送られずに残る", async () => {
    await openSheet();
    const release = holdWrites(fakeState.server);
    await userEvent.fill(box(), "先の文");
    await commandEnter();
    await expect.element(button("送る")).toBeDisabled();
    await userEvent.fill(box(), "次の文");
    await commandEnter();
    await expect.element(box()).toHaveValue("次の文");
    release();
    await expect.element(button("送る")).toBeEnabled();
    expect(saved()).toEqual(["元のコメント", "先の文"]);
  });

  it("定型文を直しているときは、command + return で定型文が保存され、コメントは送られない", async () => {
    await openSheet();
    await userEvent.click(button("定型文を編集"));
    await userEvent.click(button("元の定型文"));
    await userEvent.fill(box(), "直した定型文");
    await commandEnter();
    await vi.waitFor(() => {
      expect(savedTemplates(fakeState.server)).toEqual(["直した定型文"]);
    });
    await expect.element(box()).toHaveValue("");
    expect(saved()).toEqual(["元のコメント"]);
  });
});

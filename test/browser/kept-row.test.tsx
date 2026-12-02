import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { queryClient } from "../../apps/ui/client/src/queries";
import { notifyChanged } from "./changes-fake";
import {
  fakeState,
  newServer,
  savedChoice,
  savedTexts,
  settleOnServer,
} from "./gateway-fake";
import { action, request } from "./gateway-seed";
import {
  commentTool,
  GRID_WINDOW,
  NARROW,
  open as openWide,
  resize,
} from "./pc-helpers";
import { openScreen, rail, shown } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};
const goneMark = () => page.getByRole("img", { name: "並びから外れた行" });
const choice = (name: string) => page.getByRole("button", { name });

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

afterEach(async () => {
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
    await userEvent.click(
      page
        .getByRole("tablist", { name: "表示するもの" })
        .getByRole("button", { name: "コメント" }),
    );
    await userEvent.fill(
      page.getByRole("textbox", { name: "コメント" }),
      "残した行へのコメント",
    );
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

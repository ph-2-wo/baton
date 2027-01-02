import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import type { Row } from "../../apps/ui/client/src/rows";
import { ScreenHead } from "../../apps/ui/client/src/ScreenHead";
import { TabBar } from "../../apps/ui/client/src/TabBar";
import "../../apps/ui/client/src/styles.css";
import { CAROUSEL_WINDOW, NARROW, resize } from "./pc-helpers";

const THREAD = "019e60fc-0518-7c21-9596-980fe97225ba";

const head = (agent: string, place: string, sessionId: string) =>
  render(
    <ScreenHead
      sessionId={sessionId}
      onExampleLimit={vi.fn<() => void>()}
      loaded={{
        data: { workspace: "o/r", agent, place, examples: [] },
        scope: "open",
        error: null,
        onDropGone: vi.fn<() => void>(),
        earlier: { versions: [], error: null, retry: vi.fn<() => void>() },
        row: {
          kind: "action",
          id: "action-1",
          label: "N1",
          forecast: null,
          q: "",
          a: "t",
          item: null,
          cards: {},
        } as unknown as Row,
      }}
    />,
  );

const newSession = () =>
  page.getByRole("link", { name: "新しいセッションを立てる" });

const claudeLink = () =>
  page.getByRole("link", { name: "Claude アプリでこのセッションを開く" });
const desktopLink = () =>
  page.getByRole("link", {
    name: "Claude デスクトップアプリでこのセッションを開く",
  });
const ways = () =>
  page.getByRole("button", { name: "セッションの開き方を選ぶ" });
const sheet = () =>
  page.getByRole("dialog", { name: "このセッションの開き方" });
const way = (name: string) => sheet().getByRole("link", { name, exact: false });

// 押したリンクの先（claude.ai と claude://）へは、テストのブラウザを移らせない。
const stopNavigation = (e: MouseEvent) => {
  if (e.target instanceof Element && e.target.closest("a")) {
    e.preventDefault();
  }
};

beforeEach(() => {
  localStorage.clear();
  window.addEventListener("click", stopNavigation);
});

afterEach(async () => {
  await cleanup();
  window.removeEventListener("click", stopNavigation);
  localStorage.clear();
  await resize(NARROW);
});

describe("上の行の、セッションをアプリで開くリンク", () => {
  it("codex かつ local のセッションは、ChatGPT デスクトップアプリでそのスレッドを開くリンクを、同じタブから開く形で出す", async () => {
    await head("codex", "local", THREAD);
    const link = page.getByRole("link", {
      name: "ChatGPT デスクトップアプリでこのセッションを開く",
    });
    await expect
      .element(link)
      .toHaveAttribute("href", `codex://threads/${THREAD}`);
    await expect.element(link).not.toHaveAttribute("target");
  });

  it("claude-code かつ cloud のセッションは、Claude アプリのリンクを新しいタブで開く", async () => {
    await head("claude-code", "cloud", "cse_01abc");
    const link = page.getByRole("link", {
      name: "Claude アプリでこのセッションを開く",
    });
    await expect.element(link).toHaveAttribute("target", "_blank");
  });
});

describe("Claude のセッションの開き方", () => {
  it("840px 以上で Claude デスクトップアプリを選ぶと、次に開いたときも、同じリンクがデスクトップアプリで開く", async () => {
    await resize(CAROUSEL_WINDOW);
    await head("claude-code", "cloud", "cse_01abc");
    await ways().click();
    await expect
      .element(
        way("claude.ai").getByRole("img", { name: "押したときの開き方" }),
      )
      .toBeVisible();
    await way("Claude デスクトップアプリ").click();
    await expect.element(sheet()).not.toBeInTheDocument();
    await cleanup();

    await head("claude-code", "cloud", "cse_01abc");
    await expect
      .element(desktopLink())
      .toHaveAttribute("href", "claude://code/session_01abc");
    await expect.element(desktopLink()).not.toHaveAttribute("target");
  });

  it("claude.ai を選び直すと、次に開いたときも、同じリンクが https の URL で開く", async () => {
    localStorage.setItem("baton.claude-open", "desktop");
    await resize(CAROUSEL_WINDOW);
    await head("claude-code", "cloud", "cse_01abc");
    await ways().click();
    await way("claude.ai").click();
    await cleanup();

    await head("claude-code", "cloud", "cse_01abc");
    await expect
      .element(claudeLink())
      .toHaveAttribute("href", "https://claude.ai/code/session_01abc");
  });

  it("シートの選択肢は、押すとそのセッションを開くリンク", async () => {
    await resize(CAROUSEL_WINDOW);
    await head("claude-code", "cloud", "cse_01abc");
    await ways().click();
    await expect
      .element(way("Claude デスクトップアプリ"))
      .toHaveAttribute("href", "claude://code/session_01abc");
    await expect
      .element(way("claude.ai"))
      .toHaveAttribute("href", "https://claude.ai/code/session_01abc");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
  });

  it("840px 未満では、開き方を選ぶボタンを出さず、選んである開き方で開く", async () => {
    localStorage.setItem("baton.claude-open", "desktop");
    await head("claude-code", "cloud", "cse_01abc");
    await expect
      .element(desktopLink())
      .toHaveAttribute("href", "claude://code/session_01abc");
    expect(ways().query()).toBeNull();
  });

  it("codex かつ local のセッションには、開き方を選ぶボタンを出さない", async () => {
    await resize(CAROUSEL_WINDOW);
    await head("codex", "local", THREAD);
    await expect
      .element(
        page.getByRole("link", {
          name: "ChatGPT デスクトップアプリでこのセッションを開く",
        }),
      )
      .toBeVisible();
    expect(ways().query()).toBeNull();
  });
});

describe("下のバーの、新しいセッションのリンク", () => {
  it("claude-code かつ cloud のセッションには出す", async () => {
    await render(
      <TabBar
        tab={null}
        session={{ workspace: "o/r", agent: "claude-code", place: "cloud" }}
      />,
    );
    await expect.element(newSession()).toBeVisible();
  });

  it("codex かつ local のセッションには出さない", async () => {
    await render(
      <TabBar
        tab={null}
        session={{ workspace: "o/r", agent: "codex", place: "local" }}
      />,
    );
    await expect
      .element(page.getByRole("button", { name: "コメント" }))
      .toBeVisible();
    await expect.element(newSession()).not.toBeInTheDocument();
  });

  it("出さないときも、その場所を空け、コメントと ⋯ を、出すときと同じ位置に置く", async () => {
    const bar = (agent: string, place: string) => (
      <TabBar tab={null} session={{ workspace: "o/r", agent, place }} />
    );
    const left = (name: string) =>
      page.getByRole("button", { name }).element().getBoundingClientRect().left;
    const { rerender } = await render(bar("codex", "local"));
    await expect.element(newSession()).not.toBeInTheDocument();
    const without = [left("コメント"), left("見る範囲")];
    await rerender(bar("claude-code", "cloud"));
    await expect.element(newSession()).toBeVisible();
    expect([left("コメント"), left("見る範囲")]).toEqual(without);
  });
});

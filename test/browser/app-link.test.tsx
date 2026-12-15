import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import type { Row } from "../../apps/ui/client/src/rows";
import { ScreenHead } from "../../apps/ui/client/src/ScreenHead";
import { TabBar } from "../../apps/ui/client/src/TabBar";
import "../../apps/ui/client/src/styles.css";

const THREAD = "019e60fc-0518-7c21-9596-980fe97225ba";

const head = (agent: string, place: string, sessionId: string) =>
  render(
    <ScreenHead
      sessionId={sessionId}
      loaded={{
        data: { workspace: "o/r", agent, place, examples: [] },
        scope: "open",
        error: null,
        onDropGone: vi.fn<() => void>(),
        row: {
          kind: "action",
          id: "action-1",
          label: "N1",
          replaces: "",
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

afterEach(async () => {
  await cleanup();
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

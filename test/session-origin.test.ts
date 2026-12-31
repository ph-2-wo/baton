import { describe, expect, it } from "vitest";
import { appLinkOf } from "../apps/ui/client/src/sessionOrigin";

describe("appLinkOf", () => {
  it("claude-code かつ cloud のセッションは、Claude アプリのセッションの URL を開く", () => {
    const link = appLinkOf("claude-code", "cloud");
    expect(link?.href("cse_01abc")).toBe(
      "https://claude.ai/code/session_01abc",
    );
    expect(link?.label).toBe("screenHead.openInApp");
    expect(link?.newTab).toBe(true);
  });

  it("claude-code かつ cloud のセッションは、Claude デスクトップアプリのセッションの URL を、同じタブから開くこともできる", () => {
    const desktop = appLinkOf("claude-code", "cloud")?.desktop;
    expect(desktop?.href("cse_01abc")).toBe("claude://code/session_01abc");
    expect(desktop?.label).toBe("screenHead.openInClaudeDesktop");
    expect(desktop?.newTab).toBe(false);
  });

  it("claude-code かつ cloud のセッションは、workspace が owner/repo の形ならそのリポジトリを選んで、そうでなければ選ばずに、新しいセッションを立てる", () => {
    const link = appLinkOf("claude-code", "cloud");
    expect(link?.newSessionHref?.("o/r")).toBe(
      "https://claude.ai/code/new?repo=o%2Fr",
    );
    expect(link?.newSessionHref?.("dir")).toBe("https://claude.ai/code/new");
  });

  it("codex かつ local のセッションは、ChatGPT デスクトップアプリでそのスレッドを同じタブから開き、新しいセッションのリンクは持たない", () => {
    const link = appLinkOf("codex", "local");
    expect(link?.href("019e60fc-0518-7c21-9596-980fe97225ba")).toBe(
      "codex://threads/019e60fc-0518-7c21-9596-980fe97225ba",
    );
    expect(link?.label).toBe("screenHead.openInChatGpt");
    expect(link?.newTab).toBe(false);
    expect(link?.newSessionHref).toBeUndefined();
    expect(link?.desktop).toBeUndefined();
  });

  it.each([
    ["claude-code", "local"],
    ["codex", "cloud"],
    ["someday-agent", "somewhere"],
    ["toString", "call"],
    ["constructor", "name"],
    [null, "cloud"],
    ["claude-code", null],
    [null, null],
  ])("agent %j・place %j のセッションには、リンクが無い", (agent, place) => {
    expect(appLinkOf(agent, place)).toBeUndefined();
  });
});

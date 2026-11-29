import { describe, expect, it } from "vitest";
import { appLinkOf } from "../apps/ui/client/src/sessionOrigin";

describe("appLinkOf", () => {
  it("claude-code かつ cloud のセッションは、Claude アプリのセッションの URL を開く", () => {
    const link = appLinkOf("claude-code", "cloud");
    expect(link?.href("cse_01abc")).toBe(
      "https://claude.ai/code/session_01abc",
    );
    expect(link?.label).toBe("screenHead.openInApp");
  });

  it("claude-code かつ cloud のセッションは、workspace が owner/repo の形ならそのリポジトリを選んで、そうでなければ選ばずに、新しいセッションを立てる", () => {
    const link = appLinkOf("claude-code", "cloud");
    expect(link?.newSessionHref("o/r")).toBe(
      "https://claude.ai/code/new?repo=o%2Fr",
    );
    expect(link?.newSessionHref("dir")).toBe("https://claude.ai/code/new");
  });

  it.each([
    ["claude-code", "local"],
    ["codex", "cloud"],
    ["codex", "local"],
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

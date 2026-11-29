export interface AppLinkSpec {
  href: (sessionId: string) => string;
  newSessionHref: (workspace: string) => string;
  label: "screenHead.openInApp";
}

const claudeCodeCloud: AppLinkSpec = {
  href: (sessionId) =>
    `https://claude.ai/code/session_${sessionId.replace(/^cse_/u, "")}`,
  newSessionHref: (workspace) =>
    workspace.includes("/")
      ? `https://claude.ai/code/new?repo=${encodeURIComponent(workspace)}`
      : "https://claude.ai/code/new",
  label: "screenHead.openInApp",
};

const key = (agent: string, place: string) => JSON.stringify([agent, place]);

const APP_LINKS = new Map<string, AppLinkSpec>([
  [key("claude-code", "cloud"), claudeCodeCloud],
]);

// APP_LINKS に無い agent と place の組を誤りにしないのは、agent と place の値に決まった一覧が無いため。
export function appLinkOf(
  agent: string | null,
  place: string | null,
): AppLinkSpec | undefined {
  return agent === null || place === null
    ? undefined
    : APP_LINKS.get(key(agent, place));
}

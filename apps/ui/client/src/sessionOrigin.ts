export interface AppLinkTarget {
  href: (sessionId: string) => string;
  label:
    | "screenHead.openInApp"
    | "screenHead.openInClaudeDesktop"
    | "screenHead.openInChatGpt";
  newTab: boolean;
}

export interface AppLinkSpec extends AppLinkTarget {
  desktop?: AppLinkTarget;
  newSessionHref?: (workspace: string) => string;
}

const claudeSession = (sessionId: string) =>
  `session_${sessionId.replace(/^cse_/u, "")}`;

const claudeCodeCloud: AppLinkSpec = {
  href: (sessionId) => `https://claude.ai/code/${claudeSession(sessionId)}`,
  // Claude Desktop の公式の文書に、既にあるセッションを開く URL は無い。
  // Claude Desktop の更新で、開かなくなることがある。
  desktop: {
    href: (sessionId) => `claude://code/${claudeSession(sessionId)}`,
    label: "screenHead.openInClaudeDesktop",
    newTab: false,
  },
  newSessionHref: (workspace) =>
    workspace.includes("/")
      ? `https://claude.ai/code/new?repo=${encodeURIComponent(workspace)}`
      : "https://claude.ai/code/new",
  label: "screenHead.openInApp",
  newTab: true,
};

const codexLocal: AppLinkSpec = {
  href: (sessionId) => `codex://threads/${encodeURIComponent(sessionId)}`,
  label: "screenHead.openInChatGpt",
  newTab: false,
};

const key = (agent: string, place: string) => JSON.stringify([agent, place]);

const APP_LINKS = new Map<string, AppLinkSpec>([
  [key("claude-code", "cloud"), claudeCodeCloud],
  [key("codex", "local"), codexLocal],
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

export interface SessionOrigin {
  workspace: string;
  agent: string | null;
  place: string | null;
}

export const newSessionHrefOf = (origin: SessionOrigin | undefined) =>
  origin &&
  appLinkOf(origin.agent, origin.place)?.newSessionHref?.(origin.workspace);

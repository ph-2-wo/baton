import {
  CircleCheck,
  Ellipsis,
  Inbox,
  MessageSquare,
  Plus,
} from "lucide-react";
import type { Tab } from "./rows";
import { appLinkOf } from "./sessionOrigin";
import { useText } from "./text";

interface TabBarProps {
  tab: Tab | null;
  session?: { workspace: string; agent: string | null; place: string | null };
  counts?: { R: number; A: number; other: number } | undefined;
  hasComments?: boolean | undefined;
  onTab?: ((t: Tab) => void) | undefined;
  onComment?: (() => void) | undefined;
  onScope?: (() => void) | undefined;
}

export function TabBar({
  tab,
  session,
  counts,
  hasComments = false,
  onTab,
  onComment,
  onScope,
}: TabBarProps) {
  const t = useText();
  const newSession =
    session &&
    appLinkOf(session.agent, session.place)?.newSessionHref?.(
      session.workspace,
    );
  const badge = (n: number | undefined) => <em hidden={!n}>{n}</em>;
  return (
    <div className="bottom">
      <nav className="tabbar" role="tablist" aria-label={t("tabBar.list")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "R"}
          aria-label={t("tabBar.requests")}
          onClick={() => onTab?.("R")}
        >
          <Inbox strokeWidth={1.8} aria-hidden="true" />
          {badge(counts?.R)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "A"}
          aria-label={t("tabBar.actions")}
          onClick={() => onTab?.("A")}
        >
          <CircleCheck strokeWidth={1.8} aria-hidden="true" />
          {badge(counts?.A)}
        </button>
        {newSession && (
          <a
            href={newSession}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("tabBar.newSession")}
          >
            <Plus strokeWidth={1.8} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          aria-label={t("tabBar.comments")}
          disabled={!onComment}
          onClick={onComment}
        >
          <MessageSquare strokeWidth={1.8} aria-hidden="true" />
          <i className="dot" hidden={!hasComments} />
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={t("tabBar.scope")}
          disabled={!onScope}
          onClick={onScope}
        >
          <Ellipsis strokeWidth={1.8} aria-hidden="true" />
          {badge(counts?.other)}
        </button>
      </nav>
    </div>
  );
}

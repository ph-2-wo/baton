import {
  CircleCheck,
  Inbox,
  MessageSquare,
  PanelLeft,
  Plus,
} from "lucide-react";
import type { ReactNode } from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import type { Row, Tab } from "./rows";
import { ScreenHead } from "./ScreenHead";
import { Sidebar } from "./Sidebar";
import { useSidebar } from "./sidebar";
import { appLinkOf } from "./sessionOrigin";
import { useText } from "./text";

function IconColumn({
  tab,
  counts,
  sideOpen,
  onSide,
  onTab,
}: {
  tab: Tab;
  counts: { R: number; A: number };
  sideOpen: boolean;
  onSide: () => void;
  onTab: (t: Tab) => void;
}) {
  const t = useText();
  const badge = (n: number) => <em hidden={!n}>{n}</em>;
  return (
    <nav className="pc-icons" aria-label={t("tabBar.list")}>
      <button
        type="button"
        className={sideOpen ? "ib sel" : "ib"}
        aria-label={t("pcShell.sidebar")}
        aria-pressed={sideOpen}
        onClick={onSide}
      >
        <PanelLeft strokeWidth={1.8} aria-hidden="true" />
      </button>
      <div role="tablist" className="tabs">
        <button
          type="button"
          role="tab"
          className={tab === "R" ? "ib sel" : "ib"}
          aria-selected={tab === "R"}
          aria-label={t("tabBar.requests")}
          onClick={() => {
            onTab("R");
          }}
        >
          <Inbox strokeWidth={1.8} aria-hidden="true" />
          {badge(counts.R)}
        </button>
        <button
          type="button"
          role="tab"
          className={tab === "A" ? "ib sel" : "ib"}
          aria-selected={tab === "A"}
          aria-label={t("tabBar.actions")}
          onClick={() => {
            onTab("A");
          }}
        >
          <CircleCheck strokeWidth={1.8} aria-hidden="true" />
          {badge(counts.A)}
        </button>
      </div>
    </nav>
  );
}

function Tools({
  session,
  hasComments,
  onComment,
}: {
  session: { workspace: string; agent: string | null; place: string | null };
  hasComments: boolean;
  onComment: (() => void) | undefined;
}) {
  const t = useText();
  const newSession = appLinkOf(session.agent, session.place)?.newSessionHref(
    session.workspace,
  );
  return (
    <span className="tools" role="toolbar" aria-label={t("pcShell.tools")}>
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
    </span>
  );
}

interface WideScreenProps {
  sessionId: string;
  scope: ScreenScope;
  data: ScreenPayload;
  error: Error | null;
  tab: Tab;
  rows: Row[];
  index: number;
  row: Row;
  counts: { R: number; A: number };
  onGo: (i: number) => void;
  onTab: (t: Tab) => void;
  onComment: (() => void) | undefined;
  lanes: ReactNode;
  sheets: ReactNode;
}

export function WideScreen(p: WideScreenProps) {
  const sidebar = useSidebar();
  return (
    <div className="pc" data-side={sidebar.open ? "open" : "closed"}>
      <IconColumn
        tab={p.tab}
        counts={p.counts}
        sideOpen={sidebar.open}
        onSide={sidebar.toggle}
        onTab={p.onTab}
      />
      {sidebar.open && (
        <Sidebar
          tab={p.tab}
          rows={p.rows}
          index={p.index}
          onGo={p.onGo}
          sessionId={p.sessionId}
          scope={p.scope}
          sessions={p.data.sessions}
          workspace={p.data.workspace}
        />
      )}
      <div className="pc-main">
        <ScreenHead
          session={p.data}
          sessionId={p.sessionId}
          error={p.error}
          row={p.row}
          tools={
            <Tools
              session={p.data}
              hasComments={Boolean(p.row.item?.comments.length)}
              onComment={p.onComment}
            />
          }
        />
        {p.lanes}
      </div>
      {p.sheets}
    </div>
  );
}

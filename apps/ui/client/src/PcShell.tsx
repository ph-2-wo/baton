import {
  CircleCheck,
  Inbox,
  MessageSquare,
  PanelLeft,
  Plus,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import type { Row, Tab } from "./rows";
import { ScreenHead } from "./ScreenHead";
import { Sidebar } from "./Sidebar";
import { useSidebar } from "./sidebarState";
import { useSideBySide } from "./wide";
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
        data-sidebar-toggle=""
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
  const newSession = appLinkOf(session.agent, session.place)?.newSessionHref?.(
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
  onDropGone: () => void;
  lanes: ReactNode;
  sheets: ReactNode;
  commentOpen: boolean;
}

// Esc は window の capture で先に受け、preventDefault して、BottomSheet の Esc に渡さない。
function useOverlayDismiss(on: boolean, close: () => void) {
  useEffect(() => {
    if (!on) {
      return;
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") {
        return;
      }
      e.preventDefault();
      close();
    };
    const press = (e: PointerEvent) => {
      if (
        !(e.target instanceof Element) ||
        !e.target.closest(".pc-side, [data-sidebar-toggle]")
      ) {
        close();
      }
    };
    window.addEventListener("keydown", key, { capture: true });
    document.addEventListener("pointerdown", press);
    return () => {
      window.removeEventListener("keydown", key, { capture: true });
      document.removeEventListener("pointerdown", press);
    };
  }, [on, close]);
}

export function WideScreen(p: WideScreenProps) {
  const sidebar = useSidebar();
  const room = useSideBySide();
  const [overlay, setOverlay] = useState(false);
  const squeezed = p.commentOpen && !room;
  const inFlow = sidebar.open && !squeezed;
  if (overlay && !squeezed) {
    setOverlay(false);
  }
  const closeOverlay = () => {
    setOverlay(false);
  };
  useOverlayDismiss(overlay, closeOverlay);
  const side = {
    tab: p.tab,
    rows: p.rows,
    sessionId: p.sessionId,
    scope: p.scope,
    sessions: p.data.sessions,
    workspace: p.data.workspace,
  };
  return (
    <div className="pc" data-side={inFlow ? "open" : "closed"}>
      <IconColumn
        tab={p.tab}
        counts={p.counts}
        sideOpen={inFlow || overlay}
        onSide={() => {
          if (squeezed) {
            setOverlay((o) => !o);
          } else {
            sidebar.toggle();
          }
        }}
        onTab={p.onTab}
      />
      {inFlow && (
        <Sidebar
          {...side}
          index={p.index}
          onGo={p.onGo}
          overlay={false}
          onNavigate={undefined}
        />
      )}
      {overlay && (
        <Sidebar
          {...side}
          index={p.index}
          onGo={(i) => {
            p.onGo(i);
            closeOverlay();
          }}
          overlay
          onNavigate={closeOverlay}
        />
      )}
      <div className="pc-main">
        <ScreenHead
          session={p.data}
          sessionId={p.sessionId}
          error={p.error}
          row={p.row}
          onDropGone={p.onDropGone}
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

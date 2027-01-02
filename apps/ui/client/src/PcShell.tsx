import {
  CircleCheck,
  Inbox,
  MessageSquare,
  PanelLeft,
  Plus,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { SessionSummary } from "../../../../shared/store/sessions";
import type { Row, Tab } from "./rows";
import { ScreenHead, type HeadContent } from "./ScreenHead";
import { Sidebar } from "./Sidebar";
import { useSidebar } from "./sidebarState";
import { useSideBySide } from "./wide";
import { newSessionHrefOf, type SessionOrigin } from "./sessionOrigin";
import { useText } from "./text";

function IconColumn({
  tab,
  placed,
  sideOpen,
  onSide,
}: {
  tab: Tab | null;
  placed: Placed | null;
  sideOpen: boolean;
  onSide: () => void;
}) {
  const t = useText();
  const counts = placed?.counts;
  const onTab = placed?.onTab;
  const badge = (n: number | undefined) => <em hidden={!n}>{n}</em>;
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
          onClick={() => onTab?.("R")}
        >
          <Inbox strokeWidth={1.8} aria-hidden="true" />
          {badge(counts?.R)}
        </button>
        <button
          type="button"
          role="tab"
          className={tab === "A" ? "ib sel" : "ib"}
          aria-selected={tab === "A"}
          aria-label={t("tabBar.actions")}
          onClick={() => onTab?.("A")}
        >
          <CircleCheck strokeWidth={1.8} aria-hidden="true" />
          {badge(counts?.A)}
        </button>
      </div>
    </nav>
  );
}

function Tools({
  session,
  placed,
}: {
  session: SessionOrigin | undefined;
  placed: Placed | null;
}) {
  const t = useText();
  const onComment = placed?.onComment;
  const newSession = newSessionHrefOf(session);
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
        <i className="dot" hidden={!placed?.hasComments} />
      </button>
    </span>
  );
}

export interface Placed {
  head: HeadContent;
  rows: Row[];
  index: number;
  counts: { R: number; A: number };
  hasComments: boolean;
  onGo: (i: number) => void;
  onTab: (t: Tab) => void;
  onComment: (() => void) | undefined;
  commentOpen: boolean;
}

interface WideScreenProps {
  sessionId: string;
  scope: ScreenScope | null;
  sessions: SessionSummary[];
  origin: SessionOrigin | undefined;
  tab: Tab | null;
  placed: Placed | null;
  lanes: ReactNode;
  sheets: ReactNode;
  listOpen: boolean;
  onExamples: () => void;
}

const ignoreGo = () => {
  // 中身が届く前は、行が無いので移らない。
};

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

function sideOf(p: WideScreenProps) {
  return {
    tab: p.tab,
    rows: p.placed?.rows ?? [],
    index: p.placed?.index ?? 0,
    onGo: p.placed?.onGo ?? ignoreGo,
    sessionId: p.sessionId,
    scope: p.scope,
    sessions: p.sessions,
    workspace: p.origin?.workspace,
    onExamples: p.onExamples,
  };
}

export function WideScreen(p: WideScreenProps) {
  const sidebar = useSidebar();
  const room = useSideBySide();
  const [overlay, setOverlay] = useState(false);
  const { placed } = p;
  const squeezed = (Boolean(placed?.commentOpen) || p.listOpen) && !room;
  const inFlow = sidebar.open && !squeezed;
  if (overlay && !squeezed) {
    setOverlay(false);
  }
  const closeOverlay = () => {
    setOverlay(false);
  };
  useOverlayDismiss(overlay, closeOverlay);
  const side = sideOf(p);
  return (
    <div className="pc" data-side={inFlow ? "open" : "closed"}>
      <IconColumn
        tab={p.tab}
        placed={placed}
        sideOpen={inFlow || overlay}
        onSide={() => {
          if (squeezed) {
            setOverlay((o) => !o);
          } else {
            sidebar.toggle();
          }
        }}
      />
      {inFlow && <Sidebar {...side} overlay={false} onNavigate={undefined} />}
      {overlay && (
        <Sidebar
          {...side}
          onGo={(i) => {
            side.onGo(i);
            closeOverlay();
          }}
          overlay
          onNavigate={closeOverlay}
        />
      )}
      <div className="pc-main">
        <ScreenHead
          sessionId={p.sessionId}
          loaded={placed?.head}
          onExampleLimit={p.onExamples}
          tools={<Tools session={p.origin} placed={placed} />}
        />
        {p.lanes}
      </div>
      {p.sheets}
    </div>
  );
}

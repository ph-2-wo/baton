import { useEffect, useRef } from "react";
import { Link } from "react-router";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { SessionSummary } from "../../../../shared/store/sessions";
import { sessionBase } from "./api";
import { ExamplesEntry } from "./ExampleSheet";
import type { Row, Tab } from "./rows";
import { SCOPE_ICON, SCOPES, scopePath } from "./ScopeSheet";
import { useText } from "./text";

// listed を deps に入れるのは、セッションの一覧が届く前から Sidebar を出すので、届いたときにも .cur の要素へスクロールするため。
function useCurrentInView(sessionId: string, listed: boolean) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>(".cur");
    if (list && current) {
      list.scrollTop =
        current.offsetTop - (list.clientHeight - current.offsetHeight) / 2;
    }
  }, [sessionId, listed]);
  return listRef;
}

function SessionList({
  sessions,
  sessionId,
  onNavigate,
}: {
  sessions: SessionSummary[];
  sessionId: string;
  onNavigate: (() => void) | undefined;
}) {
  const t = useText();
  const listRef = useCurrentInView(
    sessionId,
    sessions.some((s) => s.id === sessionId),
  );
  return (
    <section className="sess">
      <h2>{t("scopeSheet.sessions")}</h2>
      <div className="list" ref={listRef}>
        {sessions.map((s) => {
          const count = s.open_actions + s.open_requests;
          return (
            <Link
              key={s.id}
              className={s.id === sessionId ? "item cur" : "item"}
              to={sessionBase(s.id)}
              aria-current={s.id === sessionId}
              onClick={onNavigate}
            >
              <span className="t">{s.workspace}</span>
              <span className="sub">{s.id.slice(-4)}</span>
              <span className={count ? "n" : "n z"}>{count}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function RowList({
  tab,
  rows,
  index,
  onGo,
  workspace,
}: {
  tab: Tab | null;
  rows: Row[];
  index: number;
  onGo: (i: number) => void;
  workspace: string | undefined;
}) {
  const t = useText();
  return (
    <section className="rows">
      <h2>
        <span>
          {tab && t(tab === "R" ? "tabBar.requests" : "tabBar.actions")}
        </span>
        <span>{workspace}</span>
      </h2>
      <div className="list">
        {rows.map((r, i) =>
          r.kind === "empty" ? null : (
            <button
              key={r.id}
              type="button"
              className={i === index ? "item cur" : "item"}
              aria-current={i === index}
              onClick={() => {
                onGo(i);
              }}
            >
              <b>{r.label}</b>
              <span className="t">{r.a}</span>
            </button>
          ),
        )}
      </div>
    </section>
  );
}

export function Sidebar({
  tab,
  rows,
  index,
  onGo,
  sessionId,
  scope,
  sessions,
  workspace,
  overlay,
  onNavigate,
  onExamples,
}: {
  tab: Tab | null;
  rows: Row[];
  index: number;
  onGo: (i: number) => void;
  sessionId: string;
  scope: ScreenScope | null;
  sessions: SessionSummary[];
  workspace: string | undefined;
  overlay: boolean;
  onNavigate: (() => void) | undefined;
  onExamples: () => void;
}) {
  const t = useText();
  const base = sessionBase(sessionId);
  return (
    <aside
      className={overlay ? "pc-side over" : "pc-side"}
      aria-label={t("pcShell.sidebar")}
    >
      <SessionList
        sessions={sessions}
        sessionId={sessionId}
        onNavigate={onNavigate}
      />
      <RowList
        tab={tab}
        rows={rows}
        index={index}
        onGo={onGo}
        workspace={workspace}
      />
      <div className="scope">
        {SCOPES.map((target) => {
          const Icon = SCOPE_ICON[target];
          return (
            <Link
              key={target}
              className={target === scope ? "on" : undefined}
              to={scopePath(base, target)}
              aria-label={t(`scopeSheet.${target}`)}
              title={t(`scopeSheet.${target}`)}
              onClick={(e) => {
                // URL に scope が無いとき scopePath へ移ると、SessionPage.tsx の useScreenSource が返す key が替わる。
                // target が scope と同じでもそれで Screen の位置とシートが初めからになるので、preventDefault する。
                if (target === scope) {
                  e.preventDefault();
                }
              }}
            >
              <Icon strokeWidth={1.8} aria-hidden="true" />
            </Link>
          );
        })}
        <ExamplesEntry
          onPress={() => {
            onNavigate?.();
            onExamples();
          }}
        />
      </div>
    </aside>
  );
}

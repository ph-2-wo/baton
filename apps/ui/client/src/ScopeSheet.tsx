import { Drawer } from "@base-ui/react/drawer";
import { Link } from "react-router";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { SessionSummary } from "../../../../shared/store/sessions";
import { sessionBase } from "./api";
import { History, ListTodo } from "lucide-react";
import { ExamplesEntry } from "./ExampleSheet";
import { useText } from "./text";

export const SCOPE_ICON = { open: ListTodo, all: History } as const;
export const SCOPES = ["open", "all"] as const;

export const scopePath = (base: string, scope: ScreenScope): string =>
  `${base}?scope=${scope}`;

interface Props {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  scope: ScreenScope | null;
  sessions: SessionSummary[];
  onExamples: () => void;
}

export function ScopeSheet({
  open,
  onClose,
  sessionId,
  scope,
  sessions,
  onExamples,
}: Props) {
  const t = useText();
  const base = sessionBase(sessionId);
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
        }
      }}
      swipeDirection="right"
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="sheet-bg" />
        <Drawer.Viewport className="sheet side">
          <Drawer.Popup className="panel" aria-label={t("scopeSheet.panel")}>
            <div
              className="slist"
              role="group"
              aria-label={t("scopeSheet.sessions")}
            >
              {sessions.map((s) => {
                const count = s.open_actions + s.open_requests;
                return (
                  <Link
                    key={s.id}
                    className={`opt${s.id === sessionId ? " on" : ""}`}
                    to={sessionBase(s.id)}
                    onClick={onClose}
                  >
                    {`${s.workspace} · ${s.id.slice(-4)}${count ? ` · ${count}` : ""}`}
                  </Link>
                );
              })}
            </div>
            <div className="scopes">
              {SCOPES.map((s) => {
                const Icon = SCOPE_ICON[s];
                return (
                  <Link
                    key={s}
                    className={`opt${s === scope ? " on" : ""}`}
                    to={scopePath(base, s)}
                    onClick={(e) => {
                      // URL に scope が無いとき scopePath へ移ると、SessionPage.tsx の useScreenSource が返す key が替わる。
                      // s === scope でも、useScreenPlace の Placed と useScopeSheet の open が初期化されるので、
                      // preventDefault する。
                      if (s === scope) {
                        e.preventDefault();
                      }
                      onClose();
                    }}
                    aria-label={t(`scopeSheet.${s}`)}
                    title={t(`scopeSheet.${s}`)}
                  >
                    <Icon strokeWidth={1.8} aria-hidden="true" />
                  </Link>
                );
              })}
              <ExamplesEntry className="opt" onPress={onExamples} />
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

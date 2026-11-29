import "photoswipe/style.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import { SendError, type ScreenPayload } from "./api";
import { failureKind } from "./failureKind";
import { CommentSheet, type CommentTarget } from "./CommentSheet";
import { GlossaryContext, type GlossaryValue } from "./Glossary";
import { groupTerms } from "./glossary";
import { setHold } from "./hold";
import { Lane } from "./Lane";
import { ZoomContext } from "./Mermaid";
import { useScreen } from "./queries";
import type { CommentOpener } from "./RowView";
import { laneOpenCount, urlTab, type Row, type Tab } from "./rows";
import { ScopeSheet } from "./ScopeSheet";
import { ScreenHead } from "./ScreenHead";
import { TabBar } from "./TabBar";
import { useText } from "./text";
import { TermSheet, type OpenTerm } from "./TermSheet";
import { useScreenPlace } from "./useScreenPlace";
import { useZoomViewer } from "./useZoomViewer";

export function Message({ text }: { text: string }) {
  return <p className="message">{text}</p>;
}

export function Screen({
  sessionId,
  scope,
}: {
  sessionId: string;
  scope: ScreenScope;
}) {
  const query = useScreen(sessionId, scope);
  if (query.isPending) {
    return <Loading sessionId={sessionId} />;
  }
  if (!query.data) {
    return <LoadError error={query.error} />;
  }
  // refetch の失敗でも LoadError にせず LoadedScreen に error を渡すのは、place と draft の state を残すため。
  return (
    <LoadedScreen
      sessionId={sessionId}
      scope={scope}
      data={query.data}
      error={query.isError ? query.error : null}
    />
  );
}

export function Loading({ sessionId }: { sessionId: string }) {
  const [params] = useSearchParams();
  const placed = params.has("tab") || params.has("at");
  return (
    <>
      <div className="head">
        <div className="where">
          <span>{sessionId.slice(-4)}</span>
        </div>
      </div>
      <div className="lane" />
      <TabBar tab={placed ? urlTab(params) : null} />
    </>
  );
}

export function LoadError({ error: e }: { error: Error | null }) {
  const t = useText();
  return (
    <Message
      text={
        e instanceof SendError && e.code === "session_not_found"
          ? t("notice.sessionNotFound")
          : t(
              `screen.loadFailed.${failureKind(e) === "network" ? "network" : "unknown"}`,
            )
      }
    />
  );
}

interface LoadedProps {
  sessionId: string;
  scope: ScreenScope;
  data: ScreenPayload;
  error: Error | null;
}

function useReply() {
  const [reply, setReply] = useState<CommentTarget | null>(null);
  const [draft, setDraft] = useState("");
  const openComment: CommentOpener = useCallback(
    (row: Row, cardId: number | null) => {
      if (row.kind === "empty") {
        return;
      }
      const label =
        cardId === null ? row.q || row.a : (row.cards[cardId] ?? "");
      setDraft("");
      setReply({
        ref: { kind: row.kind, seq: row.item.seq },
        cardId,
        title: `${row.label} ${label}`,
        cards: row.cards,
      });
    },
    [],
  );
  return { reply, setReply, draft, setDraft, openComment };
}

// term に open の時点の bodies を写して持つのは、refetch で terms の body が変わっても、開いている TermSheet の中身を変えないため。
function useScreenGlossary(data: ScreenPayload, sessionId: string) {
  const [term, setTerm] = useState<OpenTerm | null>(null);
  const glossary = useMemo<GlossaryValue>(() => {
    const terms = groupTerms(data.terms, sessionId, data.workspace);
    return {
      terms,
      open: (t) => {
        // open は、refetch で terms から消えた term でも呼ばれることがある。
        const bodies = terms.get(t);
        if (bodies?.length) {
          setTerm({ term: t, bodies });
        }
      },
    };
  }, [data.terms, data.workspace, sessionId]);
  return { glossary, term, setTerm };
}

// draft を setHold の reason に足さないのは、draft は CommentSheet が開いているあいだだけ使い、"reply" で足りるため。
function useScreenHolds({
  reply,
  scopeOpen,
  zoom,
  term,
}: {
  reply: CommentTarget | null;
  scopeOpen: boolean;
  zoom: boolean;
  term: OpenTerm | null;
}) {
  useEffect(() => {
    setHold("reply", reply !== null);
  }, [reply]);
  useEffect(() => {
    setHold("scope", scopeOpen);
  }, [scopeOpen]);
  useEffect(() => {
    setHold("zoom", zoom);
  }, [zoom]);
  useEffect(() => {
    setHold("term", term !== null);
  }, [term]);
  useEffect(
    () => () => {
      for (const r of ["reply", "scope", "zoom", "term"]) {
        setHold(r, false);
      }
    },
    [],
  );
}

function usePageKeys(blocked: boolean, step: (by: number) => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (blocked) {
        return;
      }
      if (e.key === "PageDown") {
        step(1);
      }
      if (e.key === "PageUp") {
        step(-1);
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  });
}

// eslint-disable-next-line max-lines-per-function -- 画面の子8つを並べる JSX と、effect の順を保つ hook の呼び出しで、分けると props の入れ物しか作れない
function LoadedScreen({ sessionId, scope, data, error }: LoadedProps) {
  const { reply, setReply, draft, setDraft, openComment } = useReply();
  const [scopeOpen, setScopeOpen] = useState(false);
  const { zoom, openZoom } = useZoomViewer();
  const { glossary, term, setTerm } = useScreenGlossary(data, sessionId);
  useScreenHolds({ reply, scopeOpen, zoom, term });
  const { lanes, tab, index, go, remember } = useScreenPlace(data, scope);
  const switchTab = (t: Tab) => {
    remember(t, itemAt(lanes[t], index[t]).id);
  };
  usePageKeys(reply !== null || scopeOpen || zoom, (by) => {
    go(tab, index[tab] + by);
  });

  const row = itemAt(lanes[tab], index[tab]);
  let replyItem;
  if (reply?.ref.kind === "action") {
    replyItem = data.actions.find((a) => a.seq === reply.ref.seq);
  } else if (reply) {
    replyItem = data.requests.find((q) => q.seq === reply.ref.seq);
  }
  const nA = laneOpenCount(lanes.A);
  const nR = laneOpenCount(lanes.R);
  const nOther = data.sessions.filter(
    (s) => s.id !== sessionId && s.open_actions + s.open_requests > 0,
  ).length;

  return (
    <ZoomContext value={openZoom}>
      <GlossaryContext value={glossary}>
        <ScreenHead
          session={data}
          sessionId={sessionId}
          error={error}
          row={row}
        />
        {(["R", "A"] as const).map((t) => (
          <Lane
            key={t}
            rows={lanes[t]}
            index={index[t]}
            hidden={tab !== t}
            sessionId={sessionId}
            scope={scope}
            onGo={(i) => {
              go(t, i);
            }}
            onComment={openComment}
          />
        ))}
        <CommentSheet
          sessionId={sessionId}
          scope={scope}
          target={reply}
          comments={replyItem?.comments ?? []}
          templates={data.comment_templates}
          draft={draft}
          setDraft={setDraft}
          onClose={() => {
            setReply(null);
          }}
        />
        <ScopeSheet
          open={scopeOpen}
          onClose={() => {
            setScopeOpen(false);
          }}
          sessionId={sessionId}
          scope={scope}
          sessions={data.sessions}
        />
        <TermSheet
          sessionId={sessionId}
          scope={scope}
          target={term}
          onClose={() => {
            setTerm(null);
          }}
        />
        <TabBar
          tab={tab}
          session={data}
          counts={{ R: nR, A: nA, other: nOther }}
          hasComments={Boolean(row.item?.comments.length)}
          onTab={switchTab}
          onComment={
            row.item === null
              ? undefined
              : () => {
                  openComment(row, null);
                }
          }
          onScope={() => {
            setScopeOpen(true);
          }}
        />
      </GlossaryContext>
    </ZoomContext>
  );
}

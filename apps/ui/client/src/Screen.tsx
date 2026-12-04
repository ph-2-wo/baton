import "photoswipe/style.css";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import { SendError, type ScreenPayload } from "./api";
import { failureKind } from "./failureKind";
import { CommentSheet, type CommentTarget } from "./CommentSheet";
import { FileLinks } from "./FileSheet";
import { GlossaryContext, type GlossaryValue } from "./Glossary";
import { groupTerms } from "./termPlan";
import { setHold } from "./hold";
import { Lane } from "./Lane";
import { ZoomContext } from "./Mermaid";
import { useScreen } from "./queries";
import { laneOpenCount, urlTab, type Tab } from "./rows";
import { WideScreen } from "./PcShell";
import { ScopeSheet } from "./ScopeSheet";
import { ScreenHead } from "./ScreenHead";
import { TabBar } from "./TabBar";
import { useText } from "./text";
import { TermSheet, type OpenTerm } from "./TermSheet";
import { usePageKeys } from "./usePageKeys";
import { replyItemOf, useReply } from "./useReply";
import { useScreenPlace } from "./useScreenPlace";
import { useZoomViewer } from "./useZoomViewer";
import { useWide } from "./wide";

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
      readAt={query.dataUpdatedAt}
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
  readAt: number;
  error: Error | null;
}

interface Holds {
  reply: CommentTarget | null;
  scopeOpen: boolean;
  zoom: boolean;
  term: OpenTerm | null;
  wide: boolean;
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
// wide のときに reply で止めないのは、840px 以上のコメントの欄はシートでなく、横に並べて開いたまま読むため。
function useScreenHolds({ reply, scopeOpen, zoom, term, wide }: Holds) {
  useEffect(() => {
    setHold("reply", reply !== null && !wide);
  }, [reply, wide]);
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

// eslint-disable-next-line max-lines-per-function -- 840px 以上と未満の画面の組み立てと、state を持つ hook の呼び出しで、分けると props の入れ物しか作れない
function LoadedScreen({ sessionId, scope, data, readAt, error }: LoadedProps) {
  const wide = useWide();
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeShown = scopeOpen && !wide;
  const { zoom, openZoom } = useZoomViewer();
  const { glossary, term, setTerm } = useScreenGlossary(data, sessionId);
  const place = useScreenPlace(sessionId, data, readAt, scope);
  const { lanes, tab, index, go, remember, dropKept } = place;
  const row = itemAt(lanes[tab], index[tab]);
  const { reply, setReply, draft, setDraft, forgetDraft, openComment } =
    useReply(row, wide);
  useScreenHolds({ reply, scopeOpen: scopeShown, zoom, term, wide });
  const switchTab = (t: Tab) => {
    remember(t, itemAt(lanes[t], index[t]).id);
  };
  usePageKeys((reply !== null && !wide) || scopeShown || zoom, (by) => {
    go(tab, index[tab] + by);
  });
  const [focusRow, setFocusRow] = useState(false);
  const dropGone = () => {
    dropKept(tab);
    setFocusRow(true);
  };

  const replyItem = replyItemOf(lanes, reply);
  const nA = laneOpenCount(lanes.A);
  const nR = laneOpenCount(lanes.R);
  const nOther = data.sessions.filter(
    (s) => s.id !== sessionId && s.open_actions + s.open_requests > 0,
  ).length;
  const openRowComment =
    row.item === null
      ? undefined
      : () => {
          openComment(row, null);
        };

  const lanesEl = (
    <FileLinks sessionId={sessionId} place={data.place}>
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
          afterFocus={
            focusRow && t === tab
              ? () => {
                  setFocusRow(false);
                }
              : undefined
          }
        />
      ))}
    </FileLinks>
  );
  const sheets = (
    <>
      <CommentSheet
        sessionId={sessionId}
        scope={scope}
        target={reply}
        comments={replyItem?.comments ?? []}
        templates={data.comment_templates}
        draft={draft}
        setDraft={setDraft}
        forgetDraft={forgetDraft}
        onClose={() => {
          setReply(null);
        }}
      />
      <TermSheet
        sessionId={sessionId}
        scope={scope}
        target={term}
        onClose={() => {
          setTerm(null);
        }}
      />
    </>
  );

  return (
    <ZoomContext value={openZoom}>
      <GlossaryContext value={glossary}>
        {wide ? (
          <WideScreen
            sessionId={sessionId}
            scope={scope}
            data={data}
            error={error}
            tab={tab}
            rows={lanes[tab]}
            index={index[tab]}
            row={row}
            counts={{ R: nR, A: nA }}
            onGo={(i) => {
              go(tab, i);
            }}
            onTab={switchTab}
            onComment={openRowComment}
            onDropGone={dropGone}
            lanes={lanesEl}
            sheets={sheets}
            commentOpen={reply !== null}
          />
        ) : (
          <>
            <ScreenHead
              session={data}
              sessionId={sessionId}
              error={error}
              row={row}
              onDropGone={dropGone}
            />
            {lanesEl}
            {sheets}
            <ScopeSheet
              open={scopeOpen}
              onClose={() => {
                setScopeOpen(false);
              }}
              sessionId={sessionId}
              scope={scope}
              sessions={data.sessions}
            />
            <TabBar
              tab={tab}
              session={data}
              counts={{ R: nR, A: nA, other: nOther }}
              hasComments={Boolean(row.item?.comments.length)}
              onTab={switchTab}
              onComment={openRowComment}
              onScope={() => {
                setScopeOpen(true);
              }}
            />
          </>
        )}
      </GlossaryContext>
    </ZoomContext>
  );
}

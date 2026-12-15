import "photoswipe/style.css";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { SessionSummary } from "../../../../shared/store/sessions";
import { SendError, type ScreenPayload } from "./api";
import { useCachedScreen } from "./cachedScreen";
import { CommentSheet } from "./CommentSheet";
import { ExampleSheet } from "./ExampleSheet";
import { failureKind } from "./failureKind";
import { FileLinks } from "./FileSheet";
import { GlossaryContext } from "./Glossary";
import { useKeyedState } from "./keyedState";
import { Lane } from "./Lane";
import { ZoomContext } from "./Mermaid";
import { OpenedVersionContext } from "./openedVersion";
import { WideScreen, type Placed } from "./PcShell";
import { placedInUrl, urlScope, urlTab, type Tab } from "./rows";
import { ScopeSheet } from "./ScopeSheet";
import { ScreenHead } from "./ScreenHead";
import { TabBar } from "./TabBar";
import { useText } from "./text";
import { TermSheet } from "./TermSheet";
import {
  useLoadedScreen,
  type ScreenSource,
  type ShownScreen,
} from "./useLoadedScreen";
import { useExamplesSheet, type ExamplesSheetState } from "./useExamplesSheet";
import { replyItemOf } from "./useReply";
import { useWide } from "./wide";

export function Message({ text }: { text: string }) {
  return <p className="message">{text}</p>;
}

function LoadError({ error: e }: { error: Error | null }) {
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

function ScreenLanes({ shown }: { shown: ShownScreen }) {
  const { source, place, reply } = shown;
  const { lanes, tab, index, pin, go } = place;
  return (
    <FileLinks sessionId={source.sessionId} place={source.data.place}>
      <OpenedVersionContext value={pin}>
        {(["R", "A"] as const).map((t) => (
          <Lane
            key={t}
            rows={lanes[t]}
            index={index[t]}
            hidden={tab !== t}
            sessionId={source.sessionId}
            scope={source.scope}
            onGo={(i) => {
              go(t, i);
            }}
            onComment={reply.openComment}
            afterFocus={
              shown.focusRow && t === tab ? shown.endFocus : undefined
            }
          />
        ))}
      </OpenedVersionContext>
    </FileLinks>
  );
}

function ScreenSheets({
  shown,
  examples,
}: {
  shown: ShownScreen;
  examples: ExamplesSheetState;
}) {
  const { source, place, reply } = shown;
  return (
    <>
      <ExampleSheet
        sessionId={source.sessionId}
        scope={source.scope}
        open={examples.open}
        examples={source.data.examples}
        onPick={examples.pick}
        onClose={examples.close}
      />
      <CommentSheet
        sessionId={source.sessionId}
        scope={source.scope}
        target={reply.reply}
        comments={replyItemOf(place.lanes, reply.reply)?.comments ?? []}
        templates={source.data.comment_templates}
        draft={reply.draft}
        setDraft={reply.setDraft}
        forgetDraft={reply.forgetDraft}
        onClose={() => {
          reply.setReply(null);
        }}
      />
      <TermSheet
        sessionId={source.sessionId}
        scope={source.scope}
        target={shown.term}
        onClose={() => {
          shown.setTerm(null);
        }}
      />
    </>
  );
}

// useKeyedState の key を ScreenSource の key にしないのは、ScreenSource の kind が loaded でないときにも開くため。
function useScopeSheet(sessionId: string, wide: boolean) {
  const [params] = useSearchParams();
  const [open, update] = useKeyedState({
    key: `${sessionId}\n${urlScope(params) ?? ""}`,
    init: () => false,
  });
  return {
    open: open === true && !wide,
    show: () => {
      update(() => true);
    },
    close: () => {
      update(() => false);
    },
  };
}

function useFrameValues(
  sessionId: string,
  scope: ScreenScope | null,
  data: ScreenPayload | undefined,
) {
  const [params] = useSearchParams();
  const cached = useCachedScreen(sessionId, scope);
  const origin = data ?? cached.own;
  return {
    origin,
    sessions: (origin ?? cached.latest)?.sessions,
    placedTab: placedInUrl(params) ? urlTab(params) : null,
  };
}

type Frame = ReturnType<typeof useFrameValues>;

const othersOpen = (sessions: SessionSummary[], sessionId: string) =>
  sessions.filter(
    (s) => s.id !== sessionId && s.open_actions + s.open_requests > 0,
  ).length;

function NarrowScreen({
  sessionId,
  scope,
  frame,
  tab,
  placed,
  sheet,
  examples,
  lanes,
  sheets,
}: {
  sessionId: string;
  scope: ScreenScope | null;
  frame: Frame;
  tab: Tab | null;
  placed: Placed | null;
  sheet: ReturnType<typeof useScopeSheet>;
  examples: ExamplesSheetState;
  lanes: ReactNode;
  sheets: ReactNode;
}) {
  const { sessions } = frame;
  return (
    <>
      <ScreenHead sessionId={sessionId} loaded={placed?.head} />
      {lanes}
      {sheets}
      <ScopeSheet
        open={sheet.open}
        onClose={sheet.close}
        sessionId={sessionId}
        scope={scope}
        sessions={sessions ?? []}
        onExamples={() => {
          sheet.close();
          examples.show();
        }}
      />
      <TabBar
        tab={tab}
        session={frame.origin}
        counts={{
          ...placed?.counts,
          other: sessions && othersOpen(sessions, sessionId),
        }}
        hasComments={placed?.hasComments}
        onTab={placed?.onTab}
        onComment={placed?.onComment}
        onScope={sessions && sheet.show}
      />
    </>
  );
}

function Pending({ source }: { source: ScreenSource }) {
  return (
    <div className="lane" aria-busy={source.kind === "loading"}>
      {source.kind === "failed" && <LoadError error={source.error} />}
    </div>
  );
}

export function Screen({
  sessionId,
  source,
}: {
  sessionId: string;
  source: ScreenSource;
}) {
  const wide = useWide();
  const sheet = useScopeSheet(sessionId, wide);
  const loaded = source.kind === "loaded" ? source : null;
  const { glossary, openZoom, shown } = useLoadedScreen(
    loaded,
    wide,
    sheet.open,
  );
  const frame = useFrameValues(sessionId, source.scope, loaded?.data);
  const examples = useExamplesSheet(sessionId, shown, wide);
  const parts = {
    sessionId,
    scope: source.scope,
    tab: shown ? shown.place.tab : frame.placedTab,
    placed: shown?.placed ?? null,
    // key を付けるのは、Screen を作り直さずに、移った先の行とシートだけを作り直すため。
    // lanes と sheets の key を分けるのは、840px 未満では同じ親の下に並ぶため。
    lanes: shown ? (
      <ScreenLanes key={`lanes\n${shown.source.key}`} shown={shown} />
    ) : (
      <Pending source={source} />
    ),
    sheets: shown && (
      <ScreenSheets
        key={`sheets\n${shown.source.key}`}
        shown={shown}
        examples={examples}
      />
    ),
  };
  return (
    <ZoomContext value={openZoom}>
      <GlossaryContext value={glossary}>
        {wide ? (
          <WideScreen
            {...parts}
            sessions={frame.sessions ?? []}
            origin={frame.origin}
            examplesOpen={examples.open}
            onExamples={examples.show}
          />
        ) : (
          <NarrowScreen
            {...parts}
            frame={frame}
            sheet={sheet}
            examples={examples}
          />
        )}
      </GlossaryContext>
    </ZoomContext>
  );
}

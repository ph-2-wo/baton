import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import type { ScreenScope } from "../../../../shared/model/responses";
import { useChangeFeed } from "./changeFeed";
import { LoadError, Loading, Screen } from "./Screen";
import { useScreen } from "./queries";
import { decisionRows, laneOpenCount, requestRows, urlScope } from "./rows";
import { SidebarContext, useSidebarState } from "./sidebarState";

export function SessionPage() {
  const { sessionId = "" } = useParams();
  const [params] = useSearchParams();
  const sidebar = useSidebarState();
  useChangeFeed(sessionId);
  const asked = urlScope(params);
  return (
    <SidebarContext value={sidebar}>
      {asked === null ? (
        // key に sessionId を渡すのは、セッションが変わったときに DefaultScopeScreen の decided を reset するため。
        <DefaultScopeScreen key={sessionId} sessionId={sessionId} />
      ) : (
        <ScopedScreen sessionId={sessionId} scope={asked} />
      )}
    </SidebarContext>
  );
}

function ScopedScreen({
  sessionId,
  scope,
}: {
  sessionId: string;
  scope: ScreenScope;
}) {
  return (
    <Screen
      key={`${sessionId}\n${scope}`}
      sessionId={sessionId}
      scope={scope}
    />
  );
}

function DefaultScopeScreen({ sessionId }: { sessionId: string }) {
  const [decided, setDecided] = useState<ScreenScope | null>(null);
  if (decided !== null) {
    return <ScopedScreen sessionId={sessionId} scope={decided} />;
  }
  return <Deciding sessionId={sessionId} onDecide={setDecided} />;
}

function Deciding({
  sessionId,
  onDecide,
}: {
  sessionId: string;
  onDecide: (scope: ScreenScope) => void;
}) {
  const probe = useScreen(sessionId, "open");
  const loaded = probe.isFetching || probe.isError ? undefined : probe.data;
  useEffect(() => {
    if (!loaded) {
      return;
    }
    const hasOpen =
      laneOpenCount(decisionRows(loaded)) + laneOpenCount(requestRows(loaded)) >
      0;
    onDecide(hasOpen ? "open" : "all");
  }, [loaded, onDecide]);
  if (!probe.isFetching && probe.isError) {
    return <LoadError error={probe.error} />;
  }
  return <Loading sessionId={sessionId} />;
}

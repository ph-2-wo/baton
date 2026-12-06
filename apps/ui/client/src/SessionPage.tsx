import { useParams, useSearchParams } from "react-router";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { useChangeFeed } from "./changeFeed";
import { useKeyedState } from "./keyedState";
import { Screen } from "./Screen";
import { useScreen } from "./queries";
import { decisionRows, laneOpenCount, requestRows, urlScope } from "./rows";
import { SidebarContext, useSidebarState } from "./sidebarState";
import type { ScreenSource } from "./useLoadedScreen";

export function SessionPage() {
  const { sessionId = "" } = useParams();
  const [params] = useSearchParams();
  const sidebar = useSidebarState();
  useChangeFeed(sessionId);
  const source = useScreenSource(sessionId, urlScope(params));
  return (
    <SidebarContext value={sidebar}>
      <Screen sessionId={sessionId} source={source} />
    </SidebarContext>
  );
}

const hasOpen = (d: ScreenPayload) =>
  laneOpenCount(decisionRows(d)) + laneOpenCount(requestRows(d)) > 0;

function useDecidedScope(sessionId: string, asked: ScreenScope | null) {
  const [decided, setDecided] = useKeyedState<ScreenScope | null>(
    asked === null ? { key: sessionId, init: () => null } : null,
  );
  const scope = asked ?? decided;
  const query = useScreen(sessionId, scope ?? "open");
  const probed = query.isFetching || query.isError ? undefined : query.data;
  if (scope === null && probed) {
    setDecided(() => (hasOpen(probed) ? "open" : "all"));
  }
  return { scope, query };
}

function useScreenSource(
  sessionId: string,
  asked: ScreenScope | null,
): ScreenSource {
  const { scope, query } = useDecidedScope(sessionId, asked);
  if (scope === null) {
    return !query.isFetching && query.isError
      ? { kind: "failed", scope, error: query.error }
      : { kind: "loading", scope };
  }
  if (query.isPending) {
    return { kind: "loading", scope };
  }
  if (!query.data) {
    return { kind: "failed", scope, error: query.error };
  }
  return {
    kind: "loaded",
    key: [sessionId, asked === null ? "decided" : "asked", scope].join("\n"),
    sessionId,
    scope,
    data: query.data,
    readAt: query.dataUpdatedAt,
    error: query.isError ? query.error : null,
  };
}

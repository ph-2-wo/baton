import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { SCREEN_KEY, screenQuery } from "./queries";

function ownOf(
  qc: QueryClient,
  sessionId: string,
  scope: ScreenScope | null,
): ScreenPayload | undefined {
  const order: ScreenScope[] =
    scope === "all" ? ["all", "open"] : ["open", "all"];
  for (const s of order) {
    const data = qc.getQueryData(screenQuery(sessionId, s).queryKey);
    if (data) {
      return data;
    }
  }
  return undefined;
}

function latestOf(qc: QueryClient): ScreenPayload | undefined {
  let latest: { at: number; data: ScreenPayload } | undefined;
  for (const [key, data] of qc.getQueriesData<ScreenPayload>({
    queryKey: [SCREEN_KEY],
  })) {
    const at = qc.getQueryState(key)?.dataUpdatedAt ?? 0;
    if (data && (latest === undefined || at > latest.at)) {
      latest = { at, data };
    }
  }
  return latest?.data;
}

export function useCachedScreen(sessionId: string, scope: ScreenScope | null) {
  const qc = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => qc.getQueryCache().subscribe(onChange),
    [qc],
  );
  const own = useSyncExternalStore(subscribe, () =>
    ownOf(qc, sessionId, scope),
  );
  const latest = useSyncExternalStore(subscribe, () => latestOf(qc));
  return { own, latest };
}

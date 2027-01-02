import {
  QueryClient,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { Choice, RequestChoice } from "../../../../shared/model/actions";
import type {
  ScreenAction,
  ScreenRequest,
  ScreenScope,
} from "../../../../shared/model/responses";
import {
  loadEarlierVersions,
  loadScreen,
  putChoice,
  putDone,
  type ItemKind,
} from "./api";
import {
  chainComments,
  withComments,
  type CommentsUpdate,
} from "./chainComments";
import { isHeld } from "./hold";
import { keptCache } from "./keptRows";
import { pressRow, readCountingLeaves } from "./leaves";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: () => !isHeld() },
  },
});

// SCREEN_KEY は、terms・comment_templates・examples を変えたとき全 screenQuery を invalidate する。
export const SCREEN_KEY = "screen";

export const screenQuery = (sessionId: string, scope: ScreenScope) =>
  queryOptions({
    queryKey: [SCREEN_KEY, sessionId, scope],
    queryFn: ({ signal }) =>
      readCountingLeaves(sessionId, scope, signal, () =>
        loadScreen(sessionId, scope),
      ),
  });

export const useScreen = (sessionId: string, scope: ScreenScope) =>
  useQuery(screenQuery(sessionId, scope));

export interface ItemRef {
  kind: ItemKind;
  seq: number;
}

// staleTime を Infinity にするのは、出し直した件には決着もカードも書けず、loadEarlierVersions が返す内容が後から変わらないため。
export const useEarlierVersions = (sessionId: string, ref: ItemRef | null) =>
  useQuery(
    queryOptions({
      queryKey: ["earlier-versions", sessionId, ref?.kind, ref?.seq],
      queryFn:
        ref === null
          ? skipToken
          : () => loadEarlierVersions(sessionId, ref.kind, ref.seq),
      staleTime: Infinity,
    }),
  );

function screenCache(qc: QueryClient, sessionId: string, scope: ScreenScope) {
  const { queryKey: key } = screenQuery(sessionId, scope);
  return {
    readAction: (seq: number) =>
      qc.getQueryData(key)?.actions.find((a) => a.seq === seq),
    readRequest: (seq: number) =>
      qc.getQueryData(key)?.requests.find((q) => q.seq === seq),
    updateAction: (seq: number, f: (a: ScreenAction) => ScreenAction) =>
      qc.setQueryData(key, (d) =>
        d
          ? { ...d, actions: d.actions.map((a) => (a.seq === seq ? f(a) : a)) }
          : d,
      ),
    updateRequest: (seq: number, f: (q: ScreenRequest) => ScreenRequest) =>
      qc.setQueryData(key, (d) =>
        d
          ? {
              ...d,
              requests: d.requests.map((q) => (q.seq === seq ? f(q) : q)),
            }
          : d,
      ),
    readComments: (ref: ItemRef) => {
      const d = qc.getQueryData(key);
      return chainComments(
        (ref.kind === "action" ? d?.actions : d?.requests) ?? [],
        ref.seq,
      );
    },
    updateComments: ({ kind, seq }: ItemRef, f: CommentsUpdate) =>
      qc.setQueryData(key, (d) => {
        if (d === undefined) {
          return d;
        }
        return kind === "action"
          ? { ...d, actions: d.actions.map((a) => withComments(a, seq, f)) }
          : { ...d, requests: d.requests.map((q) => withComments(q, seq, f)) };
      }),
  };
}

// screenQuery の中身に無い item は、keptCache（画面に残した行の item の表）を読み書きする。
export function useItemCache(sessionId: string, scope: ScreenScope) {
  const qc = useQueryClient();
  const { queryKey: key } = screenQuery(sessionId, scope);
  const screen = screenCache(qc, sessionId, scope);
  const kept = keptCache(qc, sessionId, scope);
  const inAction = (seq: number) => (screen.readAction(seq) ? screen : kept);
  const inRequest = (seq: number) => (screen.readRequest(seq) ? screen : kept);
  const updateAction = (seq: number, f: (a: ScreenAction) => ScreenAction) =>
    inAction(seq).updateAction(seq, f);
  const updateRequest = (seq: number, f: (q: ScreenRequest) => ScreenRequest) =>
    inRequest(seq).updateRequest(seq, f);
  // 出し直した件を画面に残しているときは、残した行の item と、出し直した後の item の両方が、同じ Comment を持つ。
  const updateComments = (ref: ItemRef, f: CommentsUpdate) => {
    screen.updateComments(ref, f);
    kept.updateComments(ref, f);
  };
  const readComment = (ref: ItemRef, commentId: number) =>
    [...screen.readComments(ref), ...kept.readComments(ref)].find(
      (c) => c.comment_id === commentId,
    );
  const readAction = (seq: number) => inAction(seq).readAction(seq);
  const readRequest = (seq: number) => inRequest(seq).readRequest(seq);
  // 進行中の refetch が、setQueryData で入れた値を mutation の前の screenQuery の data で上書きしないよう cancel する。
  const settle = () => qc.cancelQueries({ queryKey: key });
  return {
    updateAction,
    updateRequest,
    updateComments,
    readComment,
    readAction,
    readRequest,
    settle,
  };
}

export function useChoice(sessionId: string, scope: ScreenScope, seq: number) {
  const cache = useItemCache(sessionId, scope);
  const setCurrent = (current: ScreenAction["current"]) =>
    cache.updateAction(seq, (a) => ({ ...a, current }));
  return useMutation({
    mutationFn: (choice: Choice | null) =>
      putChoice(sessionId, seq, choice?.key ?? null),
    onMutate: async (choice) => {
      const unpress = pressRow(sessionId, scope, "action", seq);
      await cache.settle();
      const prev = cache.readAction(seq)?.current ?? null;
      setCurrent({
        idx: -1,
        actor: "user",
        choice_key: choice?.key ?? null,
        kind: choice?.kind ?? null,
        reason: choice?.reason ?? null,
        note: null,
        decided_at: new Date().toISOString(),
        decided_turn: prev?.decided_turn ?? 0,
      });
      return { prev, unpress };
    },
    onError: (_e, _v, ctx) => {
      ctx?.unpress();
      setCurrent(ctx?.prev ?? null);
    },
    // 進行中の refetch が mutation の前の current を返しうるので、setCurrent の前に settle で cancel する。
    onSuccess: async (r) => {
      await cache.settle();
      setCurrent(r.current);
    },
  });
}

type Decision = NonNullable<ScreenRequest["current"]>;

const doneChoice = (
  done: boolean,
  choice: RequestChoice | undefined,
): Pick<Decision, "choice_key" | "kind" | "reason"> =>
  done
    ? {
        choice_key: choice?.key ?? null,
        kind: choice?.kind ?? "completed",
        reason: choice?.reason ?? null,
      }
    : { choice_key: null, kind: null, reason: null };

export function useDone(sessionId: string, scope: ScreenScope, seq: number) {
  const cache = useItemCache(sessionId, scope);
  const setCurrent = (current: ScreenRequest["current"]) =>
    cache.updateRequest(seq, (q) => ({ ...q, current }));
  return useMutation({
    mutationFn: (v: { done: boolean; choice?: RequestChoice }) =>
      putDone(sessionId, seq, v.done, v.choice?.key),
    onMutate: async ({ done, choice }) => {
      const unpress = pressRow(sessionId, scope, "request", seq);
      await cache.settle();
      const prev = cache.readRequest(seq)?.current ?? null;
      setCurrent({
        idx: -1,
        actor: "user",
        ...doneChoice(done, choice),
        note: null,
        decided_at: new Date().toISOString(),
        decided_turn: prev?.decided_turn ?? 0,
      });
      return { prev, unpress };
    },
    onError: (_e, _v, ctx) => {
      ctx?.unpress();
      setCurrent(ctx?.prev ?? null);
    },
    // 進行中の refetch が mutation の前の current を返しうるので、setCurrent の前に settle で cancel する。
    onSuccess: async (r) => {
      await cache.settle();
      setCurrent(r.current);
    },
  });
}

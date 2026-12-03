import {
  QueryClient,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  Choice,
  Comment,
  RequestChoice,
} from "../../../../shared/model/actions";
import type {
  ScreenAction,
  ScreenRequest,
  ScreenScope,
} from "../../../../shared/model/responses";
import {
  deleteComment,
  loadCardHistory,
  loadScreen,
  patchComment,
  postComment,
  putChoice,
  putDone,
  type ItemKind,
} from "./api";
import { isHeld } from "./hold";
import { keptCache } from "./keptRows";
import { pressRow, readCountingLeaves, stayHere } from "./leaves";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: () => !isHeld() },
  },
});

// SCREEN_KEY は、terms か comment_templates の変更で全 screenQuery を invalidate するための queryKey[0]。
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

// staleTime を Infinity にするのは、loadCardHistory が返す内容が、同じ ref.seq なら後から変わらないため。
export const useCardHistory = (sessionId: string, ref: ItemRef | null) =>
  useQuery(
    queryOptions({
      queryKey: ["card-history", sessionId, ref?.kind, ref?.seq],
      queryFn:
        ref === null
          ? skipToken
          : () => loadCardHistory(sessionId, ref.kind, ref.seq),
      staleTime: Infinity,
    }),
  );

type Item = ScreenAction | ScreenRequest;

type ItemUpdate = <T extends Item>(item: T) => T;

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
  };
}

// screenQuery の中身に無い item は、keptCache（画面に残した行の item の表）を読み書きする。
function useItemCache(sessionId: string, scope: ScreenScope) {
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
  const update = (ref: ItemRef, f: ItemUpdate) =>
    ref.kind === "action"
      ? updateAction(ref.seq, f)
      : updateRequest(ref.seq, f);
  const readAction = (seq: number) => inAction(seq).readAction(seq);
  const readRequest = (seq: number) => inRequest(seq).readRequest(seq);
  const read = (ref: ItemRef): Item | undefined =>
    ref.kind === "action" ? readAction(ref.seq) : readRequest(ref.seq);
  // 進行中の refetch が、setQueryData で入れた値を mutation の前の screenQuery の data で上書きしないよう cancel する。
  const settle = () => qc.cancelQueries({ queryKey: key });
  return {
    updateAction,
    updateRequest,
    update,
    readAction,
    readRequest,
    read,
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

let tempId = 0;
export const isPendingComment = (c: Comment) => c.comment_id < 0;

// add・edit・remove は、失敗すると comments を元に戻して reject し、draft は useCommentEditor.ts が扱う。
// eslint-disable-next-line max-lines-per-function -- 足す・直す・消すの3つの mutation の並びで、分けると useAddComment などが並ぶだけになる
export function useCommentWrites(sessionId: string, scope: ScreenScope) {
  const cache = useItemCache(sessionId, scope);
  const setComments = (ref: ItemRef, f: (cs: Comment[]) => Comment[]) =>
    cache.update(ref, (item) => ({ ...item, comments: f(item.comments) }));
  const add = useMutation({
    mutationFn: (v: { ref: ItemRef; text: string; cardId: number | null }) =>
      postComment(sessionId, v.ref.kind, v.ref.seq, v.text, v.cardId),
    onMutate: async (v) => {
      stayHere();
      await cache.settle();
      const id = --tempId;
      const c: Comment = {
        comment_id: id,
        seq: v.ref.seq,
        card_id: v.cardId,
        text: v.text,
        created_at: new Date().toISOString(),
        updated_at: null,
      };
      setComments(v.ref, (cs) => [...cs, c]);
      return { id };
    },
    onError: (_e, v, ctx) =>
      setComments(v.ref, (cs) => cs.filter((c) => c.comment_id !== ctx?.id)),
    onSuccess: (c, v, ctx) =>
      setComments(v.ref, (cs) =>
        cs.map((x) => (x.comment_id === ctx.id ? c : x)),
      ),
  });
  const edit = useMutation({
    mutationFn: (v: { ref: ItemRef; commentId: number; text: string }) =>
      patchComment(sessionId, v.commentId, v.text),
    onMutate: async (v) => {
      await cache.settle();
      const prev = cache
        .read(v.ref)
        ?.comments.find((c) => c.comment_id === v.commentId);
      setComments(v.ref, (cs) =>
        cs.map((c) =>
          c.comment_id === v.commentId
            ? { ...c, text: v.text, updated_at: new Date().toISOString() }
            : c,
        ),
      );
      return { prev };
    },
    onError: (_e, v, ctx) => {
      const prev = ctx?.prev;
      if (prev) {
        setComments(v.ref, (cs) =>
          cs.map((c) => (c.comment_id === v.commentId ? prev : c)),
        );
      }
    },
    onSuccess: (r, v) =>
      setComments(v.ref, (cs) =>
        cs.map((c) =>
          c.comment_id === v.commentId ? { ...c, updated_at: r.updated_at } : c,
        ),
      ),
  });
  const remove = useMutation({
    mutationFn: (v: { ref: ItemRef; commentId: number }) =>
      deleteComment(sessionId, v.commentId),
    onMutate: async (v) => {
      await cache.settle();
      const prev = cache.read(v.ref)?.comments ?? [];
      setComments(v.ref, (cs) =>
        cs.filter((c) => c.comment_id !== v.commentId),
      );
      return { prev };
    },
    onError: (_e, v, ctx) => {
      if (ctx) {
        setComments(v.ref, () => ctx.prev);
      }
    },
  });
  return { add, edit, remove };
}

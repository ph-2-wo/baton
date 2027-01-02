// ScreenExample は、ほかのセッション・scope の screenQuery の data.examples にも入る。
// mark と restore だけ onMutate で足さないのは、足す ScreenExample の id をサーバーが決めるため。
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { EXAMPLE_LIMITS } from "../../../../shared/model/limits";
import type {
  ScreenExample,
  ScreenScope,
} from "../../../../shared/model/responses";
import {
  deleteExample,
  postExample,
  restoreExample,
  SendError,
  type ItemKind,
} from "./api";
import { SCREEN_KEY, screenQuery } from "./queries";

// 無いセッションも 404 なので、status でなく code で見分ける。
export const isExampleGone = (e: unknown) =>
  e instanceof SendError && e.code === "example_not_found";

export const isExampleLimit = (e: unknown) =>
  e instanceof SendError && e.code === "too_many_examples";

const byId = (a: ScreenExample, b: ScreenExample) => a.id - b.id;

function useExampleCache(sessionId: string, scope: ScreenScope) {
  const qc = useQueryClient();
  const { queryKey: key } = screenQuery(sessionId, scope);
  const setExamples = (f: (examples: ScreenExample[]) => ScreenExample[]) =>
    qc.setQueryData(key, (d) => (d ? { ...d, examples: f(d.examples) } : d));
  const put = (x: ScreenExample) =>
    setExamples((xs) =>
      xs.some((e) => e.id === x.id) ? xs : [...xs, x].toSorted(byId),
    );
  return {
    put,
    drop: async (id: number) => {
      await qc.cancelQueries({ queryKey: key });
      setExamples((xs) => xs.filter((e) => e.id !== id));
    },
    added: async (x: ScreenExample) => {
      await qc.cancelQueries({ queryKey: key });
      put(x);
    },
    // 先頭だけで全部のセッション・scope に当てるので、screenQuery の queryKey は使えない。
    markStale: () =>
      // eslint-disable-next-line @tanstack/query/prefer-query-options -- 上の理由で、先頭だけの queryKey を書く。
      qc.invalidateQueries({ queryKey: [SCREEN_KEY], refetchType: "none" }),
  };
}

// 一覧を開いている間は setHold が自動の読み直しを止めるので、ほかの画面が付けた例が data.examples に無いことがある。
// onError でなく mutationFn の中で読み直すのは、読み直しの失敗を mutateAsync の呼び出し側へ投げるため。
function useRereadAtLimit(sessionId: string, scope: ScreenScope) {
  const qc = useQueryClient();
  const { queryKey: key } = screenQuery(sessionId, scope);
  return async (send: () => Promise<ScreenExample>) => {
    try {
      return await send();
    } catch (e) {
      const held = qc.getQueryData(key)?.examples.length ?? 0;
      if (isExampleLimit(e) && held !== EXAMPLE_LIMITS.marked) {
        await qc.refetchQueries(
          { queryKey: key, exact: true },
          { throwOnError: true },
        );
      }
      throw e;
    }
  };
}

export function useExampleWrites(sessionId: string, scope: ScreenScope) {
  const cache = useExampleCache(sessionId, scope);
  const rereadAtLimit = useRereadAtLimit(sessionId, scope);
  const mark = useMutation({
    mutationFn: (v: { kind: ItemKind; seq: number }) =>
      rereadAtLimit(() => postExample(sessionId, v.kind, v.seq)),
    onSuccess: cache.added,
    onSettled: cache.markStale,
  });
  const remove = useMutation({
    mutationFn: (x: ScreenExample) => deleteExample(sessionId, x.id),
    onMutate: (x) => cache.drop(x.id),
    onError: (e, x) => {
      if (!isExampleGone(e)) {
        cache.put(x);
      }
    },
    onSettled: cache.markStale,
  });
  const restore = useMutation({
    mutationFn: (x: ScreenExample) =>
      rereadAtLimit(() => restoreExample(sessionId, x.id)),
    onSuccess: cache.added,
    onSettled: cache.markStale,
  });
  return { mark, remove, restore };
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ScreenTerm } from "../../../../shared/model/requests";
import type { ScreenScope } from "../../../../shared/model/responses";
import { deleteTermBody, restoreTermBody } from "./api";
import { SCREEN_KEY, screenQuery } from "./queries";

const byTerm = (a: ScreenTerm, b: ScreenTerm) => {
  if (a.term < b.term) {
    return -1;
  }
  if (a.term > b.term) {
    return 1;
  }
  return a.id - b.id;
};

export function useTermWrites(sessionId: string, scope: ScreenScope) {
  const qc = useQueryClient();
  const { queryKey: key } = screenQuery(sessionId, scope);
  const setTerms = (f: (terms: ScreenTerm[]) => ScreenTerm[]) =>
    qc.setQueryData(key, (d) => (d ? { ...d, terms: f(d.terms) } : d));
  const without = (t: ScreenTerm) =>
    setTerms((ts) => ts.filter((x) => x.id !== t.id));
  const back = (t: ScreenTerm) =>
    setTerms((ts) =>
      ts.some((x) => x.id === t.id) ? ts : [...ts, t].sort(byTerm),
    );
  // remove と restore が書き換える ScreenTerm は、ほかのセッションの screenQuery の data.terms にも入る。
  const markStale = () =>
    // eslint-disable-next-line @tanstack/query/prefer-query-options -- screenQuery の queryKey は sessionId と scope を含むので、上の理由で先頭だけの queryKey を書く。
    qc.invalidateQueries({ queryKey: [SCREEN_KEY], refetchType: "none" });
  const remove = useMutation({
    mutationFn: (t: ScreenTerm) => deleteTermBody(sessionId, t.id),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: key });
      without(t);
    },
    onError: (_e, t) => back(t),
    onSettled: markStale,
  });
  const restore = useMutation({
    mutationFn: (t: ScreenTerm) => restoreTermBody(sessionId, t.id),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: key });
      back(t);
    },
    onError: (_e, t) => without(t),
    onSettled: markStale,
  });
  return { remove, restore };
}

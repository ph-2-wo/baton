// CommentTemplate は、ほかのセッション・scope の screenQuery の data.comment_templates にも入る。
// add だけ onMutate で足さないのは、postCommentTemplate が作る CommentTemplate の id をサーバーが決めるため。
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CommentTemplate,
  ScreenScope,
} from "../../../../shared/model/responses";
import {
  deleteCommentTemplate,
  patchCommentTemplate,
  postCommentTemplate,
  SendError,
} from "./api";
import { SCREEN_KEY, screenQuery } from "./queries";

// 無いセッションも 404 なので、status でなく code で見分ける。
export const isGone = (e: unknown) =>
  e instanceof SendError && e.code === "comment_template_not_found";

const byId = (a: CommentTemplate, b: CommentTemplate) => a.id - b.id;

// eslint-disable-next-line max-lines-per-function -- 作る・直す・消すの3つの mutation の並びで、分けると useAddCommentTemplate などが並ぶだけになる
export function useCommentTemplateWrites(
  sessionId: string,
  scope: ScreenScope,
) {
  const qc = useQueryClient();
  const { queryKey: key } = screenQuery(sessionId, scope);
  const setTemplates = (
    f: (templates: CommentTemplate[]) => CommentTemplate[],
  ) =>
    qc.setQueryData(key, (d) =>
      d ? { ...d, comment_templates: f(d.comment_templates) } : d,
    );
  const read = (id: number) =>
    qc.getQueryData(key)?.comment_templates.find((t) => t.id === id);
  // 先頭だけで全部のセッション・scope に当てるので、screenQuery の queryKey は使えない。
  const markStale = () =>
    // eslint-disable-next-line @tanstack/query/prefer-query-options -- 上の理由で、先頭だけの queryKey を書く。
    qc.invalidateQueries({ queryKey: [SCREEN_KEY], refetchType: "none" });

  const add = useMutation({
    mutationFn: (body: string) => postCommentTemplate(sessionId, body),
    onSuccess: async (t) => {
      await qc.cancelQueries({ queryKey: key });
      setTemplates((ts) =>
        ts.some((x) => x.id === t.id) ? ts : [...ts, t].toSorted(byId),
      );
    },
    onSettled: markStale,
  });
  const edit = useMutation({
    mutationFn: (v: { id: number; body: string }) =>
      patchCommentTemplate(sessionId, v.id, v.body),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = read(v.id);
      setTemplates((ts) =>
        ts.map((t) => (t.id === v.id ? { ...t, body: v.body } : t)),
      );
      return { prev };
    },
    onError: (e, v, ctx) => {
      if (isGone(e)) {
        setTemplates((ts) => ts.filter((t) => t.id !== v.id));
        return;
      }
      const prev = ctx?.prev;
      if (prev) {
        setTemplates((ts) => ts.map((t) => (t.id === v.id ? prev : t)));
      }
    },
    onSettled: markStale,
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteCommentTemplate(sessionId, id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = read(id);
      setTemplates((ts) => ts.filter((t) => t.id !== id));
      return { prev };
    },
    onError: (e, _id, ctx) => {
      const prev = ctx?.prev;
      if (prev && !isGone(e)) {
        setTemplates((ts) => [...ts, prev].toSorted(byId));
      }
    },
    onSettled: markStale,
  });
  return { add, edit, remove };
}

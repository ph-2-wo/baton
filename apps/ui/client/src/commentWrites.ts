import { useMutation } from "@tanstack/react-query";
import type { Comment } from "../../../../shared/model/actions";
import type { ScreenScope } from "../../../../shared/model/responses";
import { deleteComment, patchComment, postComment } from "./api";
import { restoreComment } from "./chainComments";
import { stayHere } from "./leaves";
import { useItemCache, type ItemRef } from "./queries";

let tempId = 0;
export const isPendingComment = (c: Comment) => c.comment_id < 0;

// add・edit・remove は、失敗すると chain_comments を元に戻して reject し、draft は useCommentEditor.ts が扱う。
// eslint-disable-next-line max-lines-per-function -- 足す・直す・消すの3つの mutation の並びで、分けると useAddComment などが並ぶだけになる
export function useCommentWrites(sessionId: string, scope: ScreenScope) {
  const cache = useItemCache(sessionId, scope);
  const setComments = cache.updateComments;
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
    onError: (_e, v, ctx) => {
      setComments(v.ref, (cs) => cs.filter((c) => c.comment_id !== ctx?.id));
    },
    onSuccess: (c, v, ctx) => {
      setComments(v.ref, (cs) =>
        cs.map((x) => (x.comment_id === ctx.id ? c : x)),
      );
    },
  });
  const edit = useMutation({
    mutationFn: (v: { ref: ItemRef; commentId: number; text: string }) =>
      patchComment(sessionId, v.commentId, v.text),
    onMutate: async (v) => {
      await cache.settle();
      const prev = cache.readComment(v.ref, v.commentId);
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
    onSuccess: (r, v) => {
      setComments(v.ref, (cs) =>
        cs.map((c) =>
          c.comment_id === v.commentId ? { ...c, updated_at: r.updated_at } : c,
        ),
      );
    },
  });
  const remove = useMutation({
    mutationFn: (v: { ref: ItemRef; commentId: number }) =>
      deleteComment(sessionId, v.commentId),
    onMutate: async (v) => {
      await cache.settle();
      const prev = cache.readComment(v.ref, v.commentId);
      setComments(v.ref, (cs) =>
        cs.filter((c) => c.comment_id !== v.commentId),
      );
      return { prev };
    },
    onError: (_e, v, ctx) => {
      const prev = ctx?.prev;
      if (prev) {
        setComments(v.ref, (cs) => restoreComment(cs, prev));
      }
    },
  });
  return { add, edit, remove };
}

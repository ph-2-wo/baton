import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  COMMENT_MAX_LENGTH,
  charLength,
} from "../../../../shared/model/limits";
import type { CommentTarget } from "./CommentSheet";
import { logUnexpected } from "./failureKind";
import { useCommentWrites } from "./commentWrites";
import { useFailMarks } from "./useFailMarks";
import type { ScreenScope } from "../../../../shared/model/responses";

// key は送った順の番号で、送り直した後も一覧の並びを保つのに使う。
export interface Unsent {
  key: number;
  text: string;
  cardId: number | null;
}

interface Args {
  sessionId: string;
  scope: ScreenScope;
  target: CommentTarget | null;
  draft: string;
  setDraft: (s: string) => void;
  forgetDraft: (target: CommentTarget) => void;
}

// draft.trim() で数えるのは、送る文が draft.trim() で、decision-schema.ts はその文の charLength で上限を見るため。
export const exceedsLimit = (draft: string) =>
  charLength(draft.trim()) > COMMENT_MAX_LENGTH;

// eslint-disable-next-line max-lines-per-function -- 分けると状態を受け渡す入れ物しか作れない
export function useCommentEditor({
  sessionId,
  scope,
  target,
  draft,
  setDraft,
  forgetDraft,
}: Args) {
  const writes = useCommentWrites(sessionId, scope);
  const sending = writes.add.isPending || writes.edit.isPending;
  const [editing, setEditing] = useState<number | null>(null);
  const [unsent, setUnsent] = useState<Unsent[]>([]);
  const nextKeyRef = useRef(0);
  const editFailures = useFailMarks<number>();
  const removeFailures = useFailMarks<number>();
  // 通信が終わったときの入力欄と宛先（失敗の戻しを、入力欄が空のままのときと、同じ宛先のときだけにするため）。
  const draftRef = useRef(draft);
  const targetRef = useRef(target);
  useEffect(() => {
    draftRef.current = draft;
    targetRef.current = target;
  }, [draft, target]);

  // 編集中は下書きに編集中の本文が入っているので、宛先が変わるときに前の宛先の下書きを空に戻す。
  const editingRef = useRef(editing);
  const forget = useEffectEvent(forgetDraft);
  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);
  useEffect(
    () => () => {
      if (editingRef.current !== null && target) {
        forget(target);
      }
    },
    [target],
  );

  // 宛先が変わったときの state の戻しは、CommentTemplates.tsx と同じ理由で、描画の中で行う。
  const [shown, setShown] = useState(target);
  if (shown !== target) {
    setShown(target);
    setEditing(null);
    setUnsent([]);
    editFailures.reset();
    removeFailures.reset();
  }

  const post = async (t: CommentTarget, item: Unsent) => {
    try {
      await writes.add.mutateAsync({
        ref: t.ref,
        text: item.text,
        cardId: item.cardId,
      });
    } catch (e) {
      logUnexpected(e);
      if (targetRef.current === t) {
        setUnsent((u) => [...u, item].toSorted((a, b) => a.key - b.key));
      }
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || !target || exceedsLimit(draft) || sending) {
      return;
    }
    const was = editing;
    setDraft("");
    setEditing(null);
    if (was === null) {
      nextKeyRef.current += 1;
      await post(target, {
        key: nextKeyRef.current,
        text,
        cardId: target.cardId,
      });
      return;
    }
    try {
      await writes.edit.mutateAsync({ ref: target.ref, commentId: was, text });
      editFailures.clear(was, true);
    } catch (e) {
      logUnexpected(e);
      if (targetRef.current !== target) {
        return;
      }
      if (draftRef.current === "") {
        setDraft(text);
        setEditing(was);
      }
      editFailures.put(was, true);
    }
  };

  const resend = (item: Unsent) => {
    if (!target) {
      return;
    }
    setUnsent((u) => u.filter((x) => x.key !== item.key));
    void post(target, item);
  };

  const remove = async () => {
    if (editing === null || !target) {
      return;
    }
    const id = editing;
    setEditing(null);
    try {
      await writes.remove.mutateAsync({ ref: target.ref, commentId: id });
      removeFailures.clear(id, true);
    } catch (e) {
      logUnexpected(e);
      if (targetRef.current === target) {
        setEditing(id);
        removeFailures.put(id, true);
      }
    }
  };

  return {
    editing,
    setEditing,
    unsent,
    editFailed: editFailures.marks,
    removeFailed: removeFailures.marks,
    send,
    resend,
    remove,
    sending,
  };
}

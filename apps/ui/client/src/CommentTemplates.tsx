import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  COMMENT_TEMPLATE_MAX_COUNT,
  COMMENT_TEMPLATE_MAX_LENGTH,
  charLength,
} from "../../../../shared/model/limits";
import type {
  CommentTemplate,
  ScreenScope,
} from "../../../../shared/model/responses";
import { isGone, useCommentTemplateWrites } from "./commentTemplateWrites";
import type { CommentTarget } from "./CommentSheet";
import { logUnexpected } from "./failureKind";
import { useFailMarks } from "./useFailMarks";

export type TemplateFailure = "save" | "delete";

interface EditorArgs {
  sessionId: string;
  scope: ScreenScope;
  target: CommentTarget | null;
  count: number;
  draft: string;
  setDraft: (s: string) => void;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  // onEnter は、直しているコメントの id（無ければ null）を返し、コメントを直す状態を止める。
  onEnter: () => number | null;
  // onLeave は、onEnter が返した値を受けて、コメントを直す状態を戻す。
  onLeave: (editingComment: number | null) => void;
}

// eslint-disable-next-line max-lines-per-function -- 分けると状態を受け渡す入れ物しか作れない
export function useTemplateEditor({
  sessionId,
  scope,
  target,
  count,
  draft,
  setDraft,
  boxRef,
  onEnter,
  onLeave,
}: EditorArgs) {
  const writes = useCommentTemplateWrites(sessionId, scope);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [stash, setStash] = useState({
    draft: "",
    comment: null as number | null,
  });
  const [placed, setPlaced] = useState(false);
  const failures = useFailMarks<number, TemplateFailure>();
  const [createFailed, setCreateFailed] = useState(false);
  const caretRef = useRef<number | null>(null);
  // 編集を終えた後に返った失敗の本文を入力欄に戻さないよう、通信が終わった時点の編集の状態を ref で読む。
  const editingRef = useRef(false);
  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);

  // 宛先が変わったときの state の戻しは、effect の中でなく描画の中で行う。
  // effect で戻すと、一度古い state で描いてから描き直すことになる。
  const [shown, setShown] = useState(target);
  if (shown !== target) {
    setShown(target);
    setEditing(false);
    setSelected(null);
    setPlaced(false);
    failures.reset();
    setCreateFailed(false);
  }

  useLayoutEffect(() => {
    const at = caretRef.current;
    if (at === null || !boxRef.current) {
      return;
    }
    caretRef.current = null;
    boxRef.current.focus();
    boxRef.current.setSelectionRange(at, at);
  }, [draft, boxRef]);

  const leave = () => {
    if (!editing) {
      return;
    }
    setEditing(false);
    setSelected(null);
    setDraft(stash.draft);
    onLeave(stash.comment);
  };

  const toggle = () => {
    if (editing) {
      leave();
      return;
    }
    setStash({ draft, comment: onEnter() });
    setDraft("");
    setEditing(true);
  };

  const busy =
    writes.add.isPending || writes.edit.isPending || writes.remove.isPending;
  const press = (t: CommentTemplate) => {
    if (!editing) {
      // placed が false の間の selectionEnd は、ユーザーが置いたカーソルの位置ではないので使わない。
      const at = placed
        ? (boxRef.current?.selectionEnd ?? draft.length)
        : draft.length;
      const next = draft.slice(0, at) + t.body + draft.slice(at);
      caretRef.current = at + t.body.length;
      setDraft(next);
      return;
    }
    if (busy) {
      return;
    }
    const next = selected === t.id ? null : t.id;
    setSelected(next);
    setDraft(next === null ? "" : t.body);
    if (next !== null) {
      boxRef.current?.focus();
    }
  };

  const body = draft.trim();
  const fits = body !== "" && charLength(body) <= COMMENT_TEMPLATE_MAX_LENGTH;

  const create = async () => {
    if (!fits || count >= COMMENT_TEMPLATE_MAX_COUNT) {
      return;
    }
    try {
      await writes.add.mutateAsync(body);
      setCreateFailed(false);
    } catch (e) {
      logUnexpected(e);
      setCreateFailed(true);
    }
  };

  const restoreAfterFailure = (
    e: unknown,
    id: number,
    was: string,
    op: TemplateFailure,
  ) => {
    if (isGone(e)) {
      failures.drop(id);
      return;
    }
    if (editingRef.current) {
      setSelected(id);
      setDraft(was);
    }
    failures.put(id, op);
  };

  const save = async () => {
    if (!fits || selected === null || busy) {
      return;
    }
    const id = selected;
    const was = draft;
    setSelected(null);
    setDraft("");
    try {
      await writes.edit.mutateAsync({ id, body });
      failures.clear(id, "save");
    } catch (e) {
      restoreAfterFailure(e, id, was, "save");
    }
  };

  const remove = async () => {
    if (selected === null) {
      return;
    }
    const id = selected;
    const was = draft;
    setSelected(null);
    setDraft("");
    try {
      await writes.remove.mutateAsync(id);
      failures.clear(id, "delete");
    } catch (e) {
      restoreAfterFailure(e, id, was, "delete");
    }
  };

  return {
    editing,
    selected,
    failed: failures.marks,
    createFailed,
    busy,
    canSave: fits && selected !== null,
    canCreate: fits && count < COMMENT_TEMPLATE_MAX_COUNT,
    placed: () => {
      setPlaced(true);
    },
    leave,
    toggle,
    press,
    create,
    save,
    remove,
  };
}

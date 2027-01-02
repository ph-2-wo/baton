import { useLayoutEffect, useRef } from "react";
import type { Comment } from "../../../../shared/model/actions";
import type {
  CommentTemplate,
  ScreenScope,
} from "../../../../shared/model/responses";
import { BODY_LANG } from "../../../../shared/body-lang";
import { BottomSheet } from "./BottomSheet";
import { CommentActions } from "./CommentActions";
import { CommentBox } from "./CommentBox";
import { CommentList } from "./CommentList";
import { TemplateRow } from "./CommentTemplateRow";
import { useTemplateEditor } from "./CommentTemplates";
import { isPendingComment } from "./commentWrites";
import type { ItemRef } from "./queries";
import { exceedsLimit, useCommentEditor } from "./useCommentEditor";
import { useText } from "./text";

export interface CommentTarget {
  ref: ItemRef;
  cardId: number | null;
  title: string;
  cards: Record<number, string>;
}

interface Props {
  sessionId: string;
  scope: ScreenScope;
  target: CommentTarget | null;
  comments: Comment[];
  templates: CommentTemplate[];
  draft: string;
  setDraft: (s: string) => void;
  forgetDraft: (target: CommentTarget) => void;
  onClose: () => void;
}

// eslint-disable-next-line max-lines-per-function -- コメントの一覧・定型文の列・入力欄・ボタンを並べる JSX で、分けると props の入れ物しか作れない
export function CommentSheet(props: Props) {
  const t = useText();
  const { target, comments, templates, draft, setDraft, onClose } = props;
  const {
    editing,
    setEditing,
    unsent,
    editFailed,
    removeFailed,
    send,
    resend,
    remove,
    sending,
  } = useCommentEditor(props);
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const tpl = useTemplateEditor({
    sessionId: props.sessionId,
    scope: props.scope,
    target,
    count: templates.length,
    draft,
    setDraft,
    boxRef,
    onEnter: () => {
      const was = editing;
      setEditing(null);
      return was;
    },
    onLeave: setEditing,
  });
  useLayoutEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [comments.length, unsent.length, target]);

  const over = !tpl.editing && exceedsLimit(draft);

  const pick = (c: Comment) => {
    if (isPendingComment(c) || tpl.editing) {
      return;
    }
    const next = editing === c.comment_id ? null : c.comment_id;
    setEditing(next);
    setDraft(next === null ? "" : c.text);
    if (next !== null) {
      boxRef.current?.focus();
    }
  };

  return (
    <BottomSheet
      open={target !== null}
      label={t("commentSheet.label")}
      dock
      onClose={() => {
        tpl.leave();
        onClose();
      }}
    >
      <p className="rq" lang={BODY_LANG}>
        {target?.title}
      </p>
      <CommentList
        comments={comments}
        cards={target?.cards}
        editing={editing}
        unsent={unsent}
        editFailed={editFailed}
        onPick={pick}
        onResend={resend}
        ref={listRef}
      />
      <TemplateRow
        templates={templates}
        editing={tpl.editing}
        selected={tpl.selected}
        failed={tpl.failed}
        busy={tpl.busy}
        onPress={tpl.press}
        onToggle={tpl.toggle}
      />
      <CommentBox
        draft={draft}
        setDraft={setDraft}
        boxRef={boxRef}
        onRememberCaret={tpl.placed}
        onSubmit={() => {
          void (tpl.editing ? tpl.save() : send());
        }}
        over={over}
      />
      <CommentActions
        tpl={tpl}
        editingComment={editing !== null}
        removeFailed={editing !== null && removeFailed.has(editing)}
        sending={sending}
        over={over}
        onRemove={() => {
          void remove();
        }}
        onSend={() => {
          void send();
        }}
      />
    </BottomSheet>
  );
}

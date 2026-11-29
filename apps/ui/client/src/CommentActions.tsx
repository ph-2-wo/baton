import { BookmarkPlus, Check, Send, Trash } from "lucide-react";
import type { useTemplateEditor } from "./CommentTemplates";
import { FailMark } from "./FailMark";
import { useText } from "./text";

interface Props {
  tpl: ReturnType<typeof useTemplateEditor>;
  editingComment: boolean;
  removeFailed: boolean;
  sending: boolean;
  over: boolean;
  onRemove: () => void;
  onSend: () => void;
}

// 失敗をボタンの名前にも足すのは、ボタンの aria-label が、中の FailMark の名前を読ませないため。
const namedWith =
  (t: ReturnType<typeof useText>) =>
  (name: string, failed: boolean): string =>
    failed ? t("commentActions.withFailure", { name }) : name;

function KeepButton({ tpl }: { tpl: Props["tpl"] }) {
  const t = useText();
  const named = namedWith(t);
  return (
    <button
      type="button"
      className="keep"
      disabled={!tpl.canCreate || tpl.busy}
      aria-label={named(t("commentActions.createTemplate"), tpl.createFailed)}
      onClick={() => {
        void tpl.create();
      }}
    >
      <BookmarkPlus strokeWidth={1.8} aria-hidden="true" />
      {tpl.createFailed && (
        <FailMark badge label={t("commentActions.createTemplateFailed")} />
      )}
    </button>
  );
}

export function CommentActions({
  tpl,
  editingComment,
  removeFailed,
  sending,
  over,
  onRemove,
  onSend,
}: Props) {
  const t = useText();
  const named = namedWith(t);
  return (
    <div className="acts">
      <button
        type="button"
        className="delb"
        hidden={!editingComment || tpl.editing}
        aria-label={named(t("commentActions.removeComment"), removeFailed)}
        onClick={onRemove}
      >
        <Trash strokeWidth={1.8} aria-hidden="true" />
        {removeFailed && (
          <FailMark badge label={t("commentActions.removeCommentFailed")} />
        )}
      </button>
      <button
        type="button"
        className="delb"
        hidden={!tpl.editing || tpl.selected === null}
        disabled={tpl.busy}
        aria-label={t("commentActions.removeTemplate")}
        onClick={() => {
          void tpl.remove();
        }}
      >
        <Trash strokeWidth={1.8} aria-hidden="true" />
      </button>
      {tpl.editing ? (
        <button
          type="button"
          className="send"
          disabled={!tpl.canSave || tpl.busy}
          aria-label={t("commentActions.saveTemplate")}
          onClick={() => {
            void tpl.save();
          }}
        >
          <Check strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <>
          <KeepButton tpl={tpl} />
          <button
            type="button"
            className="send"
            disabled={sending || over}
            aria-label={t("commentActions.send")}
            onClick={onSend}
          >
            <Send strokeWidth={1.8} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}

import { Pencil } from "lucide-react";
import { Trans } from "react-i18next";
import type { Comment } from "../../../../shared/model/actions";
import type { Ref } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import { FailMark } from "./FailMark";
import { transProps, useText } from "./text";
import { formatTime } from "./time";
import type { Unsent } from "./useCommentEditor";

// <card> の lang を BODY_LANG にするのは、card はエージェントが書き、commentList.timeWithCard と言語が違うことがあるため。
function TimeAndCard({ at, card }: { at: string; card: string }) {
  if (!card) {
    return formatTime(at);
  }
  return (
    <Trans
      {...transProps}
      i18nKey="commentList.timeWithCard"
      values={{ time: formatTime(at), card }}
      components={{ card: <span lang={BODY_LANG} /> }}
    />
  );
}

export function CommentList({
  comments,
  cards,
  editing,
  unsent,
  editFailed,
  onPick,
  onResend,
  ref,
}: {
  comments: Comment[];
  cards: Record<number, string> | undefined;
  editing: number | null;
  unsent: Unsent[];
  editFailed: ReadonlyMap<number, true>;
  onPick: (c: Comment) => void;
  onResend: (u: Unsent) => void;
  ref: Ref<HTMLDivElement>;
}) {
  const t = useText();
  return (
    <div className="clist" ref={ref}>
      {comments.map((c) => {
        const label = c.card_id === null ? "" : (cards?.[c.card_id] ?? "");
        const failed = editFailed.has(c.comment_id);
        return (
          <p
            key={c.comment_id}
            tabIndex={0}
            role="button"
            className={
              [editing === c.comment_id && "ed", failed && "failed"]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onClick={() => {
              onPick(c);
            }}
          >
            <span className="cbody">
              <time>
                <TimeAndCard at={c.created_at} card={label} />
                {c.updated_at && (
                  <Pencil
                    className="edited"
                    strokeWidth={1.8}
                    role="img"
                    aria-label={t("commentList.edited")}
                  />
                )}
              </time>
              {c.text}
            </span>
            {failed && <FailMark label={t("commentList.saveFailed")} />}
          </p>
        );
      })}
      {unsent.map((u) => (
        <p
          key={`unsent-${String(u.key)}`}
          tabIndex={0}
          role="button"
          className="failed"
          onClick={() => {
            onResend(u);
          }}
        >
          <span className="cbody">{u.text}</span>
          <FailMark label={t("commentList.resend")} />
        </p>
      ))}
    </div>
  );
}

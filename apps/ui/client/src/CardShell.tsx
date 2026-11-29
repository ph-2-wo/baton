import { LoaderCircle, MessageSquare } from "lucide-react";
import type { ReactNode } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import { LANG, useText } from "./text";

export interface CommentButton {
  cardId: number | null;
  label: string;
  hasComments: boolean;
  onOpen: () => void;
}

export function Spinner() {
  const t = useText();
  return (
    <LoaderCircle
      className="spin"
      strokeWidth={1.8}
      role="img"
      lang={LANG}
      aria-label={t("cardShell.loading")}
    />
  );
}

// tombKey から付ける data-tomb と data-key は、Deck.tsx が RemovedCard の開閉を見つけるのに読む。
export function CardShell({
  head,
  children,
  versions,
  foot,
  comment,
  tombKey,
  className = "",
}: {
  head?: ReactNode;
  children: ReactNode;
  versions?: ReactNode;
  foot?: ReactNode;
  comment: CommentButton | null;
  tombKey?: string;
  className?: string;
}) {
  const t = useText();
  const aria =
    comment?.cardId == null
      ? t("cardShell.comment")
      : t("cardShell.commentOn", {
          card: comment.label || t("cardShell.thisCard"),
        });
  const hasFoot = comment !== null || foot !== undefined;
  return (
    <article
      className={`card${className}${hasFoot ? "" : " nofoot"}`}
      data-tomb={tombKey === undefined ? undefined : "open"}
      data-key={tombKey}
    >
      {head}
      {/* この中で translation を置く要素には、この div の BODY_LANG でなく LANG を lang に付ける。 */}
      <div className="cb" lang={BODY_LANG}>
        {children}
      </div>
      {versions}
      <div className="cf">
        {foot}
        {comment && (
          <button
            type="button"
            className="ccbtn"
            aria-label={aria}
            onClick={comment.onOpen}
          >
            <MessageSquare strokeWidth={1.8} aria-hidden="true" />
            <i className="dot" hidden={!comment.hasComments} />
          </button>
        )}
      </div>
    </article>
  );
}

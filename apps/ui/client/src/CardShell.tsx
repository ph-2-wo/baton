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

// stopKey から付ける data-key は、Deck.tsx が、スライドの並びが変わった後に出すスライドを見つけるのに読む。
export function CardShell({
  head,
  children,
  foot,
  comment,
  stopKey,
  className = "",
}: {
  head?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  comment: CommentButton | null;
  stopKey: string;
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
      data-key={stopKey}
    >
      {head}
      {/* この中で translation を置く要素には、この div の BODY_LANG でなく LANG を lang に付ける。 */}
      <div className="cb" lang={BODY_LANG}>
        {children}
      </div>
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

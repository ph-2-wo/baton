import { X } from "lucide-react";
import type { ReactNode } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import type { CardSummary } from "../../../../shared/model/actions";
import type {
  EarlierVersion,
  RemovedCardRef,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { Content } from "./CardParts";
import { CardShell, type CommentButton } from "./CardShell";
import { ComparedText } from "./ComparedText";
import { isChangedCard } from "./deckItems";
import { EarlierState } from "./EarlierState";
import { seqLabel } from "./rows";
import { useText } from "./text";
import type { Earlier } from "./useViewedRow";
import { contentAt, isPastVersion, lastContent } from "./viewedRow";

// CardShell の .cb の外に置かれるので、ComparedText が lang に BODY_LANG を付ける。
const Topic = ({
  title,
  before,
}: {
  title: string;
  before?: string | undefined;
}) => (
  <div className="topicbox">
    <ComparedText tag="h2" className="topic" now={title} before={before} />
  </div>
);

function ContentHead({
  changed,
  older,
  title,
  before,
}: {
  changed: boolean;
  older: boolean;
  title: string | undefined;
  before: string | undefined;
}) {
  const t = useText();
  let mark: ReactNode = null;
  if (changed) {
    mark = <i className="mark" role="img" aria-label={t("cards.changed")} />;
  } else if (older) {
    mark = (
      <i
        className="mark older"
        role="img"
        aria-label={t("cards.olderChanged")}
      />
    );
  }
  if (!mark && title === undefined) {
    return null;
  }
  return (
    <div className="ch">
      {mark}
      {title !== undefined && <Topic title={title} before={before} />}
    </div>
  );
}

export function ContentCard({
  item,
  card,
  base,
  foot,
  comment,
}: {
  item: ScreenAction | ScreenRequest;
  card: CardSummary;
  base: EarlierVersion | undefined;
  foot: ReactNode;
  comment: CommentButton;
}) {
  const { content } = card;
  const changed = isChangedCard(item, card);
  const older = !changed && item.older_cards.includes(card.card_id);
  const before = changed ? contentAt(base, card.key) : undefined;
  // 中身にだけ card_id の key を付けるのは、バージョンを替えても、カードの本文の縦の位置を残すため。
  return (
    <CardShell
      head={
        <ContentHead
          key={card.card_id}
          changed={changed}
          older={older}
          title={content?.title}
          before={before?.title}
        />
      }
      foot={foot}
      comment={comment}
      stopKey={card.key}
      className={`${changed ? " changed" : ""}${isPastVersion(item) ? " past" : ""}`}
    >
      {content && <Content key={card.card_id} c={content} before={before} />}
    </CardShell>
  );
}

function Tomb({
  removed,
  onOpen,
}: {
  removed: RemovedCardRef;
  onOpen: () => void;
}) {
  const t = useText();
  const seq = seqLabel(removed.removed_in);
  return (
    <button
      type="button"
      className="tomb"
      aria-label={t("cards.removedAt", {
        name: removed.label ?? t("cards.removedName"),
        seq,
      })}
      onClick={onOpen}
    >
      {/* 名前（aria-label）は、辞書の文字と見出しを 1 つの文にするので、言語を 1 つに決められない。 */}
      <span className="vt" lang={BODY_LANG}>
        {removed.label}
      </span>
      <span className="x">{seq}</span>
    </button>
  );
}

// open を RowView.tsx が持つのは、DeckNodes.tsx が閉じた RemovedCard だけを .tombs にまとめるため。
export function RemovedCard({
  item,
  earlier,
  removed,
  open,
  foot,
  onOpen,
  onClose,
}: {
  item: ScreenAction | ScreenRequest;
  earlier: Earlier;
  removed: RemovedCardRef;
  open: boolean;
  foot: ReactNode;
  onOpen: () => void;
  onClose: () => void;
}) {
  const t = useText();
  if (!open) {
    return <Tomb removed={removed} onOpen={onOpen} />;
  }
  const content = lastContent(item, earlier.versions, removed.key);
  const title = content?.title;
  return (
    <CardShell
      head={
        title === undefined ? undefined : (
          <div className="ch">
            <Topic title={title} />
          </div>
        )
      }
      foot={
        <>
          <button
            type="button"
            className="ccbtn lbtn"
            aria-label={t("cards.close")}
            onClick={onClose}
          >
            <X strokeWidth={1.8} aria-hidden="true" />
          </button>
          {foot}
        </>
      }
      comment={null}
      stopKey={removed.key}
      className=" removed"
    >
      {content ? (
        <Content c={content} />
      ) : (
        <EarlierState error={earlier.error} />
      )}
    </CardShell>
  );
}

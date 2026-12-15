import { History, X } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import type { CardSummary } from "../../../../shared/model/actions";
import type {
  CardHistory,
  RemovedCardRef,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { Content } from "./CardParts";
import { CardShell, Spinner, type CommentButton } from "./CardShell";
import { compareCardId, isChangedCard } from "./deckItems";
import { failureKind, GONE } from "./failureKind";
import { OpenedVersionContext, openedViewIndex } from "./openedVersion";
import { useCardHistory, type ItemRef } from "./queries";
import { LANG, text, useText } from "./text";
import { Versions } from "./Versions";

const loadError = (e: unknown) =>
  text(`cards.loadFailed.${failureKind(e, GONE.card)}`);

// h2 は CardShell の .cb の外に置かれるので、ここにも lang に BODY_LANG を付ける。
const Topic = ({ title }: { title: string | undefined }) =>
  title === undefined ? null : (
    <h2 className="topic" lang={BODY_LANG}>
      {title}
    </h2>
  );

interface ContentCardProps {
  sessionId: string;
  item: ScreenAction | ScreenRequest;
  itemRef: ItemRef;
  card: CardSummary;
  comment: CommentButton;
  near: boolean;
}

const cardIdsOf = (history: CardHistory | undefined, key: string) =>
  history?.cards.find((c) => c.key === key)?.card_ids;

const contentOf = (
  history: CardHistory | undefined,
  cardId: number | null | undefined,
) => history?.contents.find((c) => c.card_id === cardId)?.content;

function useCardView({
  sessionId,
  item,
  itemRef,
  card,
  near,
}: Omit<ContentCardProps, "comment">) {
  const changed = isChangedCard(item, card);
  const opened = useContext(OpenedVersionContext);
  const target = openedViewIndex(item, itemRef.kind, opened);
  const [view, setView] = useState<number | null>(target);
  const [seen, setSeen] = useState(opened);
  if (opened !== seen) {
    setSeen(opened);
    if (target !== null) {
      setView(target);
    }
  }
  const currentAt = item.chain.length - 1;
  // useCardHistory を near で絞るのは、全部の行の ContentCard が render されたままなので、changed の全部のカードで読まないため。
  const history = useCardHistory(
    sessionId,
    view === null && !(changed && near) ? null : itemRef,
  );
  const cardIds = cardIdsOf(history.data, card.key);
  const selected = view ?? currentAt;
  const past = selected !== currentAt;
  const content = past
    ? contentOf(history.data, cardIds?.[selected])
    : card.content;
  const beforeId = compareCardId(item, card, cardIds, past);
  const before =
    beforeId === null ? undefined : contentOf(history.data, beforeId);
  return {
    changed,
    view,
    setView,
    currentAt,
    history,
    cardIds,
    selected,
    past,
    content,
    before,
  };
}

function ContentHead({
  changed,
  older,
  title,
}: {
  changed: boolean;
  older: boolean;
  title: string | undefined;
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
      <Topic title={title} />
    </div>
  );
}

export function ContentCard(props: ContentCardProps) {
  const { item, card, comment } = props;
  const t = useText();
  const v = useCardView(props);
  const { changed, view, setView, past, content } = v;
  const older = !changed && item.older_cards.includes(card.card_id);
  const foot =
    changed || older || view !== null ? (
      <button
        type="button"
        className="ccbtn lbtn"
        aria-label={t("cards.previousVersion")}
        aria-pressed={view !== null}
        onClick={() => {
          setView(view === null ? v.currentAt : null);
        }}
      >
        <History strokeWidth={1.8} aria-hidden="true" />
      </button>
    ) : undefined;
  const versions =
    view === null ? undefined : (
      <Versions
        chain={item.chain}
        cardIds={v.cardIds}
        selected={v.selected}
        error={v.history.isError ? loadError(v.history.error) : ""}
        onPick={setView}
      />
    );
  return (
    <CardShell
      head={
        <ContentHead changed={changed} older={older} title={content?.title} />
      }
      foot={foot}
      versions={versions}
      comment={comment}
      className={`${changed ? " changed" : ""}${past ? " past" : ""}`}
    >
      {content && <Content c={content} before={v.before} />}
    </CardShell>
  );
}

function Tomb({
  removed,
  removedAt,
  onOpen,
}: {
  removed: RemovedCardRef;
  removedAt: number;
  onOpen: () => void;
}) {
  const t = useText();
  return (
    <button
      type="button"
      className="tomb"
      data-tomb="closed"
      data-key={removed.key}
      aria-label={t("cards.removedAt", {
        name: removed.label ?? t("cards.removedName"),
        n: removedAt + 1,
      })}
      onClick={onOpen}
    >
      {/* 名前（aria-label）は、辞書の文字と見出しを 1 つの文にするので、言語を 1 つに決められない。 */}
      <span className="vt" lang={BODY_LANG}>
        {removed.label}
      </span>
      <span className="x">{removedAt + 1}</span>
    </button>
  );
}

// open を RowView.tsx が持つのは、RowView.tsx が閉じた RemovedCard だけを .tombs にまとめるため。
export function RemovedCard({
  sessionId,
  item,
  itemRef,
  removed,
  open,
  onOpen,
  onClose,
}: {
  sessionId: string;
  item: ScreenAction | ScreenRequest;
  itemRef: ItemRef;
  removed: RemovedCardRef;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const t = useText();
  const [view, setView] = useState<number | null>(null);
  const history = useCardHistory(sessionId, open ? itemRef : null);
  const removedAt = item.chain.indexOf(removed.removed_in);
  if (!open) {
    return <Tomb removed={removed} removedAt={removedAt} onOpen={onOpen} />;
  }
  const cardIds = cardIdsOf(history.data, removed.key);
  const selected = view ?? removedAt - 1;
  const content = contentOf(history.data, cardIds?.[selected]);
  const title = content?.title;
  const close = () => {
    setView(null);
    onClose();
  };
  let body: ReactNode = <Spinner />;
  if (history.isError) {
    body = (
      <p className="err" lang={LANG}>
        {loadError(history.error)}
      </p>
    );
  } else if (content) {
    body = <Content c={content} />;
  }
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
        <button
          type="button"
          className="ccbtn lbtn"
          aria-label={t("cards.close")}
          onClick={close}
        >
          <X strokeWidth={1.8} aria-hidden="true" />
        </button>
      }
      versions={
        <Versions
          chain={item.chain}
          cardIds={cardIds}
          selected={selected}
          error={history.isError ? loadError(history.error) : ""}
          onPick={setView}
        />
      }
      comment={null}
      tombKey={removed.key}
      className=" removed"
    >
      {body}
    </CardShell>
  );
}

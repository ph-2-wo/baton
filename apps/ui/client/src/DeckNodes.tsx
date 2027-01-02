import { itemAt } from "../../../../shared/diff";
import type {
  EarlierVersion,
  RemovedCardRef,
} from "../../../../shared/model/responses";
import { AnswerCard } from "./AnswerCards";
import { ContentCard, RemovedCard } from "./Cards";
import type { CommentButton } from "./CardShell";
import { itemComments } from "./chainComments";
import { ANSWER_STOP, deckParts } from "./deckItems";
import type { ItemRow, Row } from "./rows";
import type { Answer } from "./useAnswer";
import type { Earlier } from "./useViewedRow";
import { VersionButton, type VersionsOpener } from "./VersionButton";
import { isPastVersion } from "./viewedRow";

export type CommentOpener = (row: Row, cardId: number | null) => void;

function commentButtons(row: ItemRow, onComment: CommentOpener) {
  const comments = itemComments(row.item);
  return (cardId: number | null, label = ""): CommentButton => ({
    cardId,
    label,
    hasComments: comments.some((c) => c.card_id === cardId),
    onOpen: () => {
      onComment(row, cardId);
    },
  });
}

const versionButtons =
  ({ id: rowId, item }: ItemRow, onVersions: VersionsOpener) =>
  (stop: string, title: string) =>
    item.chain.length > 1 ? (
      <VersionButton
        past={isPastVersion(item)}
        onOpen={() => {
          onVersions({ rowId, stop, title });
        }}
      />
    ) : undefined;

export function DeckNodes({
  row,
  earlier,
  base,
  opened,
  setOpen,
  answer,
  onComment,
  onVersions,
}: {
  row: ItemRow;
  earlier: Earlier;
  base: EarlierVersion | undefined;
  opened: ReadonlySet<string>;
  setOpen: (key: string, open: boolean) => void;
  answer: Answer;
  onComment: CommentOpener;
  onVersions: VersionsOpener;
}) {
  const { item } = row;
  const versions = versionButtons(row, onVersions);
  const button = commentButtons(row, onComment);
  const tomb = (removed: RemovedCardRef) => (
    <RemovedCard
      key={`removed-${removed.key}`}
      item={item}
      earlier={earlier}
      removed={removed}
      open={opened.has(removed.key)}
      foot={versions(removed.key, removed.label ?? "")}
      onOpen={() => {
        earlier.retry();
        setOpen(removed.key, true);
      }}
      onClose={() => {
        setOpen(removed.key, false);
      }}
    />
  );
  return deckParts(item, opened).map((s) => {
    if (s.kind === "strip") {
      return (
        <div key={`tombs-${itemAt(s.removed, 0).key}`} className="tombs">
          {s.removed.map(tomb)}
        </div>
      );
    }
    if (s.kind === "removed") {
      return tomb(s.removed);
    }
    if (s.kind === "card") {
      return (
        <ContentCard
          key={`card-${s.card.key}`}
          item={item}
          card={s.card}
          base={base}
          foot={versions(s.card.key, s.card.label ?? "")}
          comment={button(s.card.card_id, s.card.label ?? "")}
        />
      );
    }
    return (
      <AnswerCard
        key="answer"
        row={row}
        base={base}
        answer={answer}
        foot={versions(ANSWER_STOP, row.q || row.a)}
        comment={button(null)}
      />
    );
  });
}

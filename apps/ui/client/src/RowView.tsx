import { ArrowDown, createLucideIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { itemAt } from "../../../../shared/diff";
import type {
  RemovedCardRef,
  ScreenScope,
} from "../../../../shared/model/responses";
import { AnswerCard } from "./AnswerCards";
import { ContentCard, RemovedCard } from "./Cards";
import type { CommentButton } from "./CardShell";
import { Deck, type DeckHandle } from "./Deck";
import { deckMode, type DeckMode } from "./deckShape";
import { SCROLLABLE } from "./deckWheel";
import { deckParts, firstChangedStop, stopMarks } from "./deckItems";
import type { Row } from "./rows";
import { Stops } from "./Stops";
import { useText } from "./text";
import { keyIsFree, useWide } from "./wide";

export type CommentOpener = (row: Row, cardId: number | null) => void;

interface RowProps {
  row: Row;
  next: Row | undefined;
  // near は、Lane.tsx の Lane の index の行とその前後の行で true で、Lane が hidden の間は false。
  near: boolean;
  current: boolean;
  onNext: () => void;
  sessionId: string;
  scope: ScreenScope;
  onComment: CommentOpener;
}

// ProductMark は、icon.svg を lucide のアイコンと同じ線で描き直したもの。
const ProductMark = createLucideIcon("product-mark", [
  [
    "path",
    {
      d: "M16 9V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 12H8",
      key: "back",
    },
  ],
  [
    "path",
    {
      d: "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z",
      key: "front",
    },
  ],
  ["path", { d: "m12 14 2 2 4-4", key: "check" }],
]);

export function RowView(props: RowProps) {
  const t = useText();
  if (props.row.kind === "empty") {
    return (
      <section className="row empty-row" tabIndex={-1}>
        <div className="deck">
          <ProductMark
            className="empty"
            strokeWidth={1.8}
            nonScalingStroke
            role="img"
            aria-label={t("rowView.empty")}
          />
        </div>
      </section>
    );
  }
  return <ItemRowView {...props} row={props.row} />;
}

type ItemRow = Exclude<Row, { kind: "empty" }>;

function DeckNodes({
  row,
  opened,
  setOpen,
  near,
  sessionId,
  scope,
  onComment,
}: Omit<RowProps, "row" | "next" | "onNext" | "current"> & {
  row: ItemRow;
  opened: ReadonlySet<string>;
  setOpen: (key: string, open: boolean) => void;
}) {
  const itemRef = { kind: row.kind, seq: row.item.seq };
  const comments = row.item.comments;
  const button = (cardId: number | null, label = ""): CommentButton => ({
    cardId,
    label,
    hasComments: comments.some((c) => c.card_id === cardId),
    onOpen: () => {
      onComment(row, cardId);
    },
  });
  const tomb = (removed: RemovedCardRef) => (
    <RemovedCard
      key={`removed-${removed.key}`}
      sessionId={sessionId}
      item={row.item}
      itemRef={itemRef}
      removed={removed}
      open={opened.has(removed.key)}
      onOpen={() => {
        setOpen(removed.key, true);
      }}
      onClose={() => {
        setOpen(removed.key, false);
      }}
    />
  );
  return deckParts(row.item, opened).map((s) => {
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
          key={s.card.card_id}
          sessionId={sessionId}
          item={row.item}
          itemRef={itemRef}
          card={s.card}
          comment={button(s.card.card_id, s.card.label ?? "")}
          near={near}
        />
      );
    }
    return (
      <AnswerCard
        key="answer"
        row={row}
        sessionId={sessionId}
        scope={scope}
        comment={button(null)}
      />
    );
  });
}

// 行の高さは、Lane が hidden の間は 0 になるので、0 の間は前に測った高さを残す。
function useRowHeight(ref: RefObject<HTMLElement | null>, on: boolean) {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !on) {
      return;
    }
    const measure = () => {
      if (el.clientHeight > 0) {
        setHeight(el.clientHeight);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [ref, on]);
  return height;
}

// Stops の slider と、横にスクロールする中身は ← → を自分で受けるので、その中のキーは渡さない。
function useDeckKeys(on: boolean, deckRef: RefObject<DeckHandle | null>) {
  useEffect(() => {
    if (!on) {
      return;
    }
    const key = (e: KeyboardEvent) => {
      if (
        (e.key !== "ArrowLeft" && e.key !== "ArrowRight") ||
        !keyIsFree(e) ||
        (e.target instanceof Element &&
          e.target.closest(`[role="slider"], ${SCROLLABLE}`))
      ) {
        return;
      }
      e.preventDefault();
      deckRef.current?.scrollBy(e.key === "ArrowRight" ? 1 : -1);
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  }, [on, deckRef]);
}

// at が ItemRowView ごとに残るのは、Lane が今いる行を変えても全部の行を render したままにしているため。
function ItemRowView({
  row,
  next,
  onNext,
  current,
  ...rest
}: RowProps & { row: ItemRow }) {
  const t = useText();
  const wide = useWide();
  const hasNext = next !== undefined && next.id !== "";
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const setOpen = (key: string, open: boolean) => {
    setOpened((o) => {
      const keys = new Set(o);
      if (open) {
        keys.add(key);
      } else {
        keys.delete(key);
      }
      return keys;
    });
  };
  const [start] = useState(() => firstChangedStop(row.item));
  const [at, setAt] = useState(start);
  const deckRef = useRef<DeckHandle>(null);
  const rowRef = useRef<HTMLElement>(null);
  const height = useRowHeight(rowRef, wide);
  const mode: DeckMode | undefined =
    wide && height > 0 ? deckMode(height) : undefined;
  useDeckKeys(current && mode === "carousel", deckRef);
  return (
    <section className="row" ref={rowRef} data-deck={mode} tabIndex={-1}>
      <Deck
        ref={deckRef}
        start={start}
        onSelect={setAt}
        frozen={mode === "grid"}
        wheelTarget={wide ? rowRef : undefined}
      >
        <DeckNodes row={row} opened={opened} setOpen={setOpen} {...rest} />
      </Deck>
      <div className="next">
        {mode !== "grid" && (
          <Stops
            marks={stopMarks(row.item, opened)}
            at={at}
            onPick={(i, jump) => deckRef.current?.scrollTo(i, jump)}
          />
        )}
        {hasNext && (
          <button
            type="button"
            className="go"
            aria-label={t("rowView.next", { label: next.label })}
            onClick={onNext}
          >
            <ArrowDown strokeWidth={1.8} aria-hidden="true" />
            <b>{next.label}</b>
          </button>
        )}
      </div>
    </section>
  );
}

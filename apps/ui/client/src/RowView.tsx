import { ArrowDown, createLucideIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import { CardShell } from "./CardShell";
import { Deck, type DeckHandle } from "./Deck";
import { DeckNodes, type CommentOpener } from "./DeckNodes";
import { deckMode, type DeckMode } from "./deckShape";
import { SCROLLABLE } from "./deckWheel";
import { firstChangedStop, stopMarks } from "./deckItems";
import { EarlierState } from "./EarlierState";
import type { ItemRow, Row } from "./rows";
import { Stops } from "./Stops";
import { useText } from "./text";
import { useAnswer, type Answer } from "./useAnswer";
import { useViewedRow, type Earlier } from "./useViewedRow";
import { VersionButton, type VersionsOpener } from "./VersionButton";
import type { VersionPick } from "./versionPick";
import { comparedVersion, isAnswerChanged } from "./viewedRow";
import { keyIsFree, useWide } from "./wide";

interface RowProps {
  row: Row;
  pick: VersionPick | null;
  next: Row | undefined;
  // near は、Lane.tsx の Lane の index の行とその前後の行で true で、Lane が hidden の間は false。
  near: boolean;
  current: boolean;
  onNext: () => void;
  sessionId: string;
  scope: ScreenScope;
  onComment: CommentOpener;
  onVersions: VersionsOpener;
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

function NextRow({
  next,
  onNext,
}: {
  next: Row | undefined;
  onNext: () => void;
}) {
  const t = useText();
  return next === undefined || next.id === "" ? null : (
    <button
      type="button"
      className="go"
      aria-label={t("rowView.next", { label: next.label })}
      onClick={onNext}
    >
      <ArrowDown strokeWidth={1.8} aria-hidden="true" />
      <b>{next.label}</b>
    </button>
  );
}

// 外したカードのうち開いているものを、key で持つ。
function useOpenedTombs(deckRef: RefObject<DeckHandle | null>) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const setOpen = (key: string, open: boolean) => {
    deckRef.current?.keep(open ? key : null);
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
  return { opened, setOpen };
}

// at が ItemRowView ごとに残るのは、Lane が今いる行を変えても全部の行を render したままにしているため。
function ItemRowView({
  row,
  earlier,
  next,
  onNext,
  current,
  ...rest
}: Pick<
  RowProps,
  "next" | "onNext" | "current" | "onComment" | "onVersions"
> & {
  row: ItemRow;
  earlier: Earlier;
  answer: Answer;
}) {
  const wide = useWide();
  const deckRef = useRef<DeckHandle>(null);
  const { opened, setOpen } = useOpenedTombs(deckRef);
  const [start] = useState(() => firstChangedStop(row.item));
  const [at, setAt] = useState(start);
  const rowRef = useRef<HTMLElement>(null);
  const height = useRowHeight(rowRef, wide);
  const mode: DeckMode | undefined =
    wide && height > 0 ? deckMode(height) : undefined;
  const base = comparedVersion(row.item, earlier.versions);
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
        <DeckNodes
          row={row}
          earlier={earlier}
          base={base}
          opened={opened}
          setOpen={setOpen}
          {...rest}
        />
      </Deck>
      <div className="next">
        {mode !== "grid" && (
          <Stops
            marks={stopMarks(row.item, opened, isAnswerChanged(row.item, base))}
            at={at}
            onPick={(i, jump) => deckRef.current?.scrollTo(i, jump)}
          />
        )}
        <NextRow next={next} onNext={onNext} />
      </div>
    </section>
  );
}

// 選んだバージョンをまだ読めていない行。
function UnreadRowView({
  error,
  next,
  onNext,
  onVersions,
}: Pick<RowProps, "next" | "onNext" | "onVersions"> & {
  error: Error | null;
}) {
  return (
    <section className="row" tabIndex={-1}>
      <div className="deck">
        <div className="cards">
          <CardShell
            foot={
              <VersionButton
                past
                onOpen={() => {
                  onVersions(null);
                }}
              />
            }
            comment={null}
            stopKey=""
            className=" past"
          >
            <EarlierState error={error} />
          </CardShell>
        </div>
      </div>
      <div className="next">
        <NextRow next={next} onNext={onNext} />
      </div>
    </section>
  );
}

function EmptyRowView() {
  const t = useText();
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

// useAnswer を ItemRowView でなくここで呼ぶのは、読めていないバージョンを選んで UnreadRowView に替わっても、返事の送信と失敗を失わないため。
function VersionedRowView({
  row,
  pick,
  near,
  sessionId,
  scope,
  ...rest
}: Omit<RowProps, "row"> & { row: ItemRow }) {
  const { viewed, earlier } = useViewedRow(sessionId, row, pick, near);
  const answer = useAnswer(sessionId, scope, row);
  return viewed.kind === "empty" ? (
    <UnreadRowView error={earlier.error} {...rest} />
  ) : (
    <ItemRowView row={viewed} earlier={earlier} answer={answer} {...rest} />
  );
}

export function RowView({ row, ...rest }: RowProps) {
  return row.kind === "empty" ? (
    <EmptyRowView />
  ) : (
    <VersionedRowView row={row} {...rest} />
  );
}

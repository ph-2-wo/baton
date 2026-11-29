import { useLayoutEffect, useRef } from "react";
import { Spinner } from "./CardShell";
import { pickVersion, scrollLeftToShow, versionRuns } from "./deckItems";
import { seqLabel } from "./rows";
import { useText } from "./text";

function runName(
  t: ReturnType<typeof useText>,
  from: number,
  to: number,
  seqOf: (i: number) => string,
): string {
  return from === to
    ? t("versions.one", { n: from + 1, seq: seqOf(from) })
    : t("versions.range", {
        from: from + 1,
        to: to + 1,
        fromSeq: seqOf(from),
        toSeq: seqOf(to),
      });
}

export function Versions({
  chain,
  cardIds,
  selected,
  error,
  onPick,
}: {
  chain: number[];
  cardIds: (number | null)[] | undefined;
  selected: number;
  error: string;
  onPick: (i: number) => void;
}) {
  const t = useText();
  const rowRef = useRef<HTMLDivElement>(null);
  const loaded = cardIds !== undefined;
  // rowRef の scrollLeft を loaded が変わったときだけ合わせるのは、onPick で選び直したときは、押した button が既に見えているため。
  // scrollIntoView を使わないのは、祖先のスクロールする要素も動かし、Deck の root node の scrollLeft まで変えるため。
  useLayoutEffect(() => {
    if (!rowRef.current || !loaded) {
      return;
    }
    const spans = [".sel", ".now"].flatMap((q) => {
      const b = rowRef.current?.querySelector<HTMLElement>(q);
      return b
        ? [{ left: b.offsetLeft, right: b.offsetLeft + b.offsetWidth }]
        : [];
    });
    rowRef.current.scrollLeft = scrollLeftToShow(
      rowRef.current.scrollLeft,
      rowRef.current.clientWidth,
      spans,
    );
  }, [loaded]);
  if (error) {
    return <p className="err">{error}</p>;
  }
  if (!cardIds) {
    return (
      <div className="vers" ref={rowRef}>
        <Spinner />
      </div>
    );
  }
  const currentAt = chain.length - 1;
  const seqOf = (i: number) => {
    const seq = chain[i];
    return seq === undefined ? "" : seqLabel(seq);
  };
  return (
    <div className="vers" ref={rowRef}>
      {versionRuns(cardIds).map(({ from, to }) => {
        const absent = cardIds[from] === null;
        const label = from === to ? String(from + 1) : `${from + 1}–${to + 1}`;
        const aria = runName(t, from, to, seqOf);
        const hasNow = from <= currentAt && currentAt <= to;
        const hasSelected = from <= selected && selected <= to;
        return (
          <button
            key={from}
            type="button"
            className={`pill${hasNow ? " now" : ""}${hasSelected ? " sel" : ""}${absent ? " none" : ""}`}
            aria-label={aria}
            aria-pressed={hasSelected}
            disabled={absent}
            onClick={() => {
              onPick(pickVersion({ from, to }, currentAt));
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

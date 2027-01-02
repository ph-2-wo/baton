import useEmblaCarousel from "embla-carousel-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import { Rail } from "./Rail";
import { reducedMotion } from "./reducedMotion";
import { RowView } from "./RowView";
import type { CommentOpener } from "./DeckNodes";
import type { Row } from "./rows";
import { laneReInitTarget } from "./stopPositions";
import { useVerticalSwipe } from "./useVerticalSwipe";
import type { VersionsOpener } from "./VersionButton";
import type { VersionPicks } from "./versionPick";

interface LaneProps {
  rows: Row[];
  picks: VersionPicks;
  index: number;
  hidden: boolean;
  sessionId: string;
  scope: ScreenScope;
  onGo: (index: number) => void;
  onComment: CommentOpener;
  onVersions: VersionsOpener;
  // afterFocus を渡すと、render の後に index の行へ focus を移してから呼ぶ。
  afterFocus?: (() => void) | undefined;
}

// preventScroll にするのは、Embla が scrollTo で動かす .track の位置を、focus のスクロールで崩さないため。
function useRowFocus(
  laneRef: RefObject<HTMLDivElement | null>,
  index: number,
  afterFocus: (() => void) | undefined,
) {
  useEffect(() => {
    if (!afterFocus) {
      return;
    }
    const rows = laneRef.current?.querySelectorAll<HTMLElement>(
      ":scope > .track > .row",
    );
    rows?.[index]?.focus({ preventScroll: true });
    afterFocus();
  }, [laneRef, index, afterFocus]);
}

function useLaneCarousel(index: number) {
  const [emblaRef, api] = useEmblaCarousel({
    axis: "y",
    watchDrag: false,
    startIndex: index,
  });
  const laneRef = useRef<HTMLDivElement | null>(null);
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      laneRef.current = el;
      emblaRef(el);
    },
    [emblaRef],
  );
  useEffect(() => {
    api?.scrollTo(index, reducedMotion());
  }, [api, index]);
  // Lane の div が hidden で display:none の間は、container と各 slide の高さが 0 になる。
  // その間の reInit で selectedScrollSnap() は 0 になるので、高さが付いた reInit で index へ戻す。
  const reInitTo = useEffectEvent((height: number, current: number) =>
    laneReInitTarget({ height, index, current }),
  );
  useEffect(() => {
    if (!api) {
      return;
    }
    const reInit = () => {
      const to = reInitTo(
        api.rootNode().clientHeight,
        api.selectedScrollSnap(),
      );
      if (to !== null) {
        api.scrollTo(to, true);
      }
    };
    api.on("reInit", reInit);
    return () => {
      api.off("reInit", reInit);
    };
  }, [api]);
  return { setRef, laneRef };
}

export function Lane({
  rows,
  picks,
  index,
  hidden,
  sessionId,
  scope,
  onGo,
  onComment,
  onVersions,
  afterFocus,
}: LaneProps) {
  const { setRef, laneRef } = useLaneCarousel(index);
  useRowFocus(laneRef, index, afterFocus);
  useVerticalSwipe(laneRef, (step) => {
    onGo(index + step);
  });
  const [railOpen, setRailOpen] = useState(false);
  return (
    <div
      className={railOpen ? "lane open" : "lane"}
      role="tabpanel"
      hidden={hidden}
      ref={setRef}
    >
      <div className="track">
        {rows.map((row, i) => (
          <RowView
            key={row.id || "empty"}
            row={row}
            pick={picks[row.id] ?? null}
            next={rows[i + 1]}
            near={!hidden && Math.abs(i - index) <= 1}
            current={!hidden && i === index}
            onNext={() => {
              onGo(i + 1);
            }}
            sessionId={sessionId}
            scope={scope}
            onComment={onComment}
            onVersions={onVersions}
          />
        ))}
      </div>
      {rows.length > 1 && (
        <>
          <div className="shade" />
          <Rail
            rows={rows}
            index={index}
            laneRef={laneRef}
            onOpen={setRailOpen}
            onGo={onGo}
          />
        </>
      )}
    </div>
  );
}

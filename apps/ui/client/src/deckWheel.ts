import { WheelGesturesPlugin } from "embla-carousel-wheel-gestures";
import { useEffect, useRef, useState, type RefObject } from "react";

export const SCROLLABLE = ".tbl, .vers";

function passWheelX(row: HTMLElement, isFrozen: () => boolean): () => void {
  const wheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) {
      return;
    }
    const scrollable =
      e.target instanceof Element ? e.target.closest(SCROLLABLE) : null;
    if (
      isFrozen() ||
      (scrollable !== null && scrollable.scrollWidth > scrollable.clientWidth)
    ) {
      e.stopPropagation();
    }
  };
  row.addEventListener("wheel", wheel, { capture: true, passive: true });
  return () => {
    row.removeEventListener("wheel", wheel, { capture: true });
  };
}

export function useFrozenWheel(
  frozen: boolean,
  target: RefObject<HTMLElement | null> | undefined,
) {
  const frozenRef = useRef(frozen);
  useEffect(() => {
    frozenRef.current = frozen;
  }, [frozen]);
  // target は Embla が初期化するときに読むので、そのとき mount 済みの要素を getter で返す。
  const [plugins] = useState(() =>
    target
      ? [
          WheelGesturesPlugin({
            get target(): Element {
              return target.current ?? document.body;
            },
          }),
        ]
      : [],
  );
  useEffect(() => {
    const row = target?.current;
    return row ? passWheelX(row, () => frozenRef.current) : undefined;
  }, [target]);
  return { frozenRef, plugins };
}

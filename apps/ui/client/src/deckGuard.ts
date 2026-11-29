// HOLD_MS は、Selection ができる前に Embla の drag を止めるため、Selection が始まる long press の時間より短くする。
export const HOLD_MS = 400;
// HOLD_SLOP は、Embla の dragThreshold の既定（10px）に揃える。
export const HOLD_SLOP = 10;
// SEL_MARGIN は、Range の両端に出る文字選択のつまみに触れた touch point も Range の上とみなすため、Range の矩形を広げる幅（px）。
export const SEL_MARGIN = 12;

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type SelectionPlace = "none" | "on" | "off";

export function selectionPlace(
  x: number,
  y: number,
  rects: readonly Rect[] | null,
): SelectionPlace {
  if (!rects) {
    return "none";
  }
  const on = rects.some(
    (q) =>
      x >= q.left - SEL_MARGIN &&
      x <= q.right + SEL_MARGIN &&
      y >= q.top - SEL_MARGIN &&
      y <= q.bottom + SEL_MARGIN,
  );
  return on ? "on" : "off";
}

export function startsDrag(place: SelectionPlace): boolean {
  return place !== "on";
}

export function clearsSelection(place: SelectionPlace): boolean {
  return place === "off";
}

function movedFromStart(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > HOLD_SLOP;
}

export interface HoldGuard {
  touchStart: (touches: number, x: number, y: number) => void;
  // touchMove は、その touchmove を Embla に届けないなら true を返す。
  touchMove: (x: number, y: number) => boolean;
  touchEnd: (remaining: number) => void;
  touchCancel: () => void;
}

// eslint-disable-next-line max-lines-per-function -- 閉包の状態（timer・origin・armed・held）を持つ状態機械で、分けると状態の受け渡しが増える
export function createHoldGuard(): HoldGuard {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let origin: { x: number; y: number } | null = null;
  let armed = false;
  let held = false;
  const disarm = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = null;
    armed = false;
  };
  const reset = () => {
    disarm();
    origin = null;
    held = false;
  };
  return {
    touchStart(touches, x, y) {
      if (touches > 1) {
        return;
      }
      reset();
      origin = { x, y };
      armed = true;
      timer = setTimeout(() => {
        timer = null;
        if (!armed) {
          return;
        }
        armed = false;
        held = true;
      }, HOLD_MS);
    },
    touchMove(x, y) {
      if (armed && origin && movedFromStart(x - origin.x, y - origin.y)) {
        disarm();
      }
      return held;
    },
    touchEnd(remaining) {
      if (remaining === 0) {
        reset();
      }
    },
    touchCancel: reset,
  };
}

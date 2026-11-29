// 本文が無ければ top と max はどちらも 0（いつも端）。
export interface BodyScroll {
  top: number;
  max: number;
}

const SWIPE_DISTANCE = 60;

export function atEdge(s: BodyScroll, down: boolean): boolean {
  return down ? s.top >= s.max - 2 : s.top <= 0;
}

// 戻り値は、Lane.tsx が onGo に渡す index に足す数で、0 のときは onGo を呼ばない。
// 端かどうかを endTop で見るのは、touchstart のときは startTop を測った要素がまだ慣性で scroll し、端に届いていないことがあるため。
export function swipeStep(
  dx: number,
  dy: number,
  startTop: number,
  endTop: number,
  max: number,
): -1 | 0 | 1 {
  const clamp = (v: number) => Math.max(0, Math.min(max, v));
  if (Math.abs(dy) < Math.abs(dx) * 1.2) {
    return 0;
  }
  if (
    Math.abs(dy) - Math.abs(clamp(endTop) - clamp(startTop)) <
    SWIPE_DISTANCE
  ) {
    return 0;
  }
  if (dy < 0 && clamp(endTop) >= max - 2) {
    return 1;
  }
  if (dy > 0 && clamp(endTop) <= 0) {
    return -1;
  }
  return 0;
}

// onBody は、スクロールできる本文の上で指を置いたか。
export function swipeStepFrom(
  dx: number,
  dy: number,
  startTop: number,
  endTop: number,
  max: number,
  onBody: boolean,
): -1 | 0 | 1 {
  if (!onBody) {
    return swipeStep(dx, dy, 0, 0, 0);
  }
  const step = swipeStep(dx, dy, startTop, endTop, max);
  if (step === 0) {
    return 0;
  }
  const startAtEdge = atEdge(
    { top: Math.max(0, Math.min(max, startTop)), max },
    step === 1,
  );
  return startAtEdge ? step : 0;
}

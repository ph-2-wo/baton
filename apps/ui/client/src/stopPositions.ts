export function stopAt(
  x: number,
  left: number,
  width: number,
  count: number,
): number {
  if (count <= 0 || width <= 0) {
    return 0;
  }
  return Math.max(
    0,
    Math.min(count - 1, Math.floor(((x - left) / width) * count)),
  );
}

export const slotHeight = (laneHeight: number, count: number): number =>
  Math.max(12, Math.min(26, (laneHeight * 0.8) / Math.max(1, count)));

export interface RailBox {
  top: number;
  bottom: number;
  right: number;
}

export function railAt(
  x: number,
  y: number,
  box: RailBox,
  count: number,
): number {
  const height = box.bottom - box.top;
  if (
    count <= 0 ||
    height <= 0 ||
    x > box.right ||
    y < box.top ||
    y > box.bottom
  ) {
    return -1;
  }
  return Math.max(
    0,
    Math.min(count - 1, Math.floor(((y - box.top) / height) * count)),
  );
}

export const railRelease = (at: number, current: number): number | null =>
  at < 0 || at === current ? null : at;

// opened は、reInit の前に閉じていて今は開いている RemovedCard の scroll snap の番号で、無ければ -1。
export interface ReInitState {
  width: number;
  kept: number;
  current: number;
  opened: number;
  closed: boolean;
}

export function reInitTarget(s: ReInitState): number | null {
  if (s.width <= 0) {
    return null;
  }
  if (s.opened >= 0) {
    return s.opened;
  }
  if (s.closed) {
    return Math.max(0, s.kept - 1);
  }
  return s.current === s.kept ? null : s.kept;
}

export const laneReInitTarget = (s: {
  height: number;
  index: number;
  current: number;
}): number | null => (s.height > 0 && s.current !== s.index ? s.index : null);

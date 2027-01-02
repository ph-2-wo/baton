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
  Math.max(24, Math.min(26, (laneHeight * 0.8) / Math.max(1, count)));

export interface Span {
  top: number;
  height: number;
}

export interface RailPlace {
  top: number;
  height: number;
  slot: number;
}

export function railPlace(frame: Span, lane: Span, count: number): RailPlace {
  const byFrame = slotHeight(frame.height, count);
  const slot =
    byFrame * count <= lane.height ? byFrame : slotHeight(lane.height, count);
  const height = Math.min(slot * count, lane.height);
  const center = frame.top + frame.height / 2 - lane.top;
  const top = Math.max(0, Math.min(lane.height - height, center - height / 2));
  return { top, height, slot };
}

export const railScrollMax = (place: RailPlace, count: number): number =>
  Math.max(0, place.slot * count - place.height);

export const railScrollTo = (
  place: RailPlace,
  count: number,
  index: number,
): number =>
  Math.max(
    0,
    Math.min(
      railScrollMax(place, count),
      (index + 0.5) * place.slot - place.height / 2,
    ),
  );

const EDGE = 0.2;
const RELATIVE_VELOCITY = 1.5;
const MIN_VELOCITY = 315;
const MAX_VELOCITY = 1575;

export function railScrollVelocity(
  y: number,
  height: number,
  scroll: number,
  max: number,
): number {
  const edge = height * EDGE;
  if (edge <= 0) {
    return 0;
  }
  const speed = (depth: number) =>
    Math.min(
      MAX_VELOCITY,
      Math.max(MIN_VELOCITY, Math.min(1, depth) * height * RELATIVE_VELOCITY),
    );
  if (y < edge && scroll > 0) {
    return -speed((edge - y) / edge);
  }
  if (y > height - edge && scroll < max) {
    return speed((y - (height - edge)) / edge);
  }
  return 0;
}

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

// before と after は、変わる前と後のスライドの data-key の並びで、shown は before で出していたもの。
// want が after に無ければ、before で shown に近い、前のスライドを出す。
export interface KeptStop {
  want: string | null;
  shown: string;
  before: readonly string[];
  after: readonly string[];
}

export function keptStop({ want, shown, before, after }: KeptStop): number {
  if (want !== null && after.includes(want)) {
    return after.indexOf(want);
  }
  const near = before
    .slice(0, before.indexOf(shown) + 1)
    .findLast((key) => after.includes(key));
  return near === undefined ? 0 : after.indexOf(near);
}

export const laneReInitTarget = (s: {
  height: number;
  index: number;
  current: number;
}): number | null => (s.height > 0 && s.current !== s.index ? s.index : null);

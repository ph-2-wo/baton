// TouchEvent を dispatchEvent で出すのは、userEvent には TouchEvent を出す関数が無いため。
// fire が dispatchEvent の後に nextFrame を待つのは、待たずに続けて出すと、React が間に re-render しないため。
export interface Point {
  x: number;
  y: number;
}

type TouchType = "touchstart" | "touchmove" | "touchend" | "touchcancel";

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

const touchesOf = (target: Element, points: Point[]) =>
  points.map(
    (p, i) => new Touch({ identifier: i, target, clientX: p.x, clientY: p.y }),
  );

// touches はその時点で画面に残る指、changed は今回動いた（置いた・離した）指。
async function fire(
  type: TouchType,
  target: Element,
  touches: Point[],
  changed: Point[],
) {
  target.dispatchEvent(
    new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      touches: touchesOf(target, touches),
      targetTouches: touchesOf(target, touches),
      changedTouches: touchesOf(target, changed),
    }),
  );
  await nextFrame();
}

export const centerOf = (el: Element): Point => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

export function finger(target: Element) {
  let at: Point | null = null;
  let others: Point[] = [];
  return {
    down: async (p: Point, more: Point[] = []) => {
      at = p;
      others = more;
      await fire("touchstart", target, [p, ...more], [p, ...more]);
    },
    move: async (p: Point) => {
      at = p;
      await fire("touchmove", target, [p, ...others], [p]);
    },
    up: async () => {
      if (at === null) {
        throw new Error("指を置いていない");
      }
      const lifted = [at, ...others];
      at = null;
      others = [];
      await fire("touchend", target, [], lifted);
    },
    // touchcancel で指の位置を消さないのは、取り消された後にも touchend が届くときのため。
    cancel: async () => {
      if (at === null) {
        throw new Error("指を置いていない");
      }
      await fire("touchcancel", target, [], [at, ...others]);
    },
  };
}

// by は置いた所から動かす量。
export async function swipe(
  target: Element,
  by: Point,
  from: Point = centerOf(target),
) {
  const f = finger(target);
  await f.down(from);
  await f.move({ x: from.x + by.x / 2, y: from.y + by.y / 2 });
  await f.move({ x: from.x + by.x, y: from.y + by.y });
  await f.up();
}

// Embla の DragTracker は、最後の動きから 170ms を超えて離すと、勢いを 0 にする。
// 勢いを残さずに引くため、離す前に待つ。
const AFTER_LAST_MOVE_MS = 200;

// by は置いた所から動かす量。
export async function drag(
  target: Element,
  by: Point,
  from: Point = centerOf(target),
) {
  const f = finger(target);
  await f.down(from);
  await f.move({ x: from.x + by.x / 2, y: from.y + by.y / 2 });
  await f.move({ x: from.x + by.x, y: from.y + by.y });
  await new Promise<void>((resolve) => {
    setTimeout(resolve, AFTER_LAST_MOVE_MS);
  });
  await f.up();
}

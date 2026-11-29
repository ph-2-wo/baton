// Embla の watchDrag に任せないのは、watchDrag が指を置いたときにしか呼ばれず、そのときには向きも、慣性で本文が端に届くかも分からないため。
// 端のカードで本文を逆向きにスクロールしようとした指まで Embla が掴んでしまう。
import { useEffect, useEffectEvent, type RefObject } from "react";
import { atEdge, swipeStepFrom, type BodyScroll } from "./swipe";
import { WIDE_QUERY } from "./wide";

function bodyScroll(target: EventTarget | null): BodyScroll {
  const card = target instanceof Element ? target.closest(".card") : null;
  const el = card?.querySelector(".cb");
  return el
    ? { top: el.scrollTop, max: el.scrollHeight - el.clientHeight }
    : { top: 0, max: 0 };
}

type Step = (step: 1 | -1) => void;

interface TouchStart {
  x: number;
  y: number;
  target: EventTarget | null;
  top: number;
  onBody: boolean;
}

function touchStartOf(e: TouchEvent): TouchStart | null {
  // .prog と .rail の上の touchstart を無視するのは、Stops.tsx と Rail.tsx がその touch point の動きを自分の操作に使うため。
  if (e.target instanceof Element && e.target.closest(".prog, .rail")) {
    return null;
  }
  const t = e.touches[0];
  if (t === undefined) {
    return null;
  }
  const m = bodyScroll(e.target);
  return {
    x: t.clientX,
    y: t.clientY,
    target: e.target,
    top: m.top,
    onBody:
      e.target instanceof Element &&
      e.target.closest(".cb") !== null &&
      m.max > 0,
  };
}

function touchListeners(step: Step) {
  let begin: TouchStart | null = null;
  const start = (e: TouchEvent) => {
    begin = touchStartOf(e);
  };
  const cancel = () => {
    begin = null;
  };
  const end = (e: TouchEvent) => {
    if (matchMedia(WIDE_QUERY).matches || begin === null) {
      return;
    }
    const t = e.changedTouches[0];
    if (t === undefined) {
      return;
    }
    const s = bodyScroll(begin.target);
    const to = swipeStepFrom(
      t.clientX - begin.x,
      t.clientY - begin.y,
      begin.top,
      s.top,
      s.max,
      begin.onBody,
    );
    cancel();
    if (to !== 0) {
      step(to);
    }
  };
  return { start, cancel, end };
}

// WheelEvent には touchstart と touchend にあたるものが無いので、atEdge は WheelEvent ごとに見る。
function wheelListener(step: Step) {
  let acc = 0;
  let lock = 0;
  return (e: WheelEvent) => {
    if (matchMedia(WIDE_QUERY).matches) {
      return;
    }
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) {
      return;
    }
    if (!atEdge(bodyScroll(e.target), e.deltaY > 0)) {
      acc = 0;
      return;
    }
    const now = Date.now();
    if (now < lock) {
      return;
    }
    acc += e.deltaY;
    if (Math.abs(acc) <= 80) {
      return;
    }
    step(acc > 0 ? 1 : -1);
    acc = 0;
    lock = now + 700;
  };
}

export function useVerticalSwipe(
  laneRef: RefObject<HTMLElement | null>,
  onStep: Step,
) {
  // touch point を動かしている間に re-render しても event listener を付け直さないよう、最新の onStep は Effect Event で読む。
  const step = useEffectEvent(onStep);
  useEffect(() => {
    const lane = laneRef.current;
    if (!lane) {
      return;
    }
    const { start, cancel, end } = touchListeners((to) => {
      step(to);
    });
    const wheel = wheelListener((to) => {
      step(to);
    });
    lane.addEventListener("touchstart", start, { passive: true });
    lane.addEventListener("touchcancel", cancel, { passive: true });
    lane.addEventListener("touchend", end, { passive: true });
    lane.addEventListener("wheel", wheel, { passive: true });
    return () => {
      lane.removeEventListener("touchstart", start);
      lane.removeEventListener("touchcancel", cancel);
      lane.removeEventListener("touchend", end);
      lane.removeEventListener("wheel", wheel);
    };
  }, [laneRef]);
}

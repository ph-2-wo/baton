import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import type { Row } from "./rows";
import {
  railAt,
  railPlace,
  railRelease,
  railScrollMax,
  railScrollTo,
  railScrollVelocity,
  type RailPlace,
  type Span,
} from "./stopPositions";
import { useText } from "./text";

interface RailProps {
  rows: Row[];
  index: number;
  laneRef: RefObject<HTMLDivElement | null>;
  onOpen: (open: boolean) => void;
  onGo: (index: number) => void;
}

const spanOf = (el: Element): Span => {
  const r = el.getBoundingClientRect();
  return { top: r.top, height: r.height };
};

function useRailFrame(ref: RefObject<HTMLElement | null>) {
  const [spans, setSpans] = useState<{ frame: Span; lane: Span } | null>(null);
  useEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) {
      return;
    }
    const ro = new ResizeObserver(() => {
      setSpans({ frame: spanOf(parent), lane: spanOf(el) });
    });
    ro.observe(el);
    ro.observe(parent);
    return () => {
      ro.disconnect();
    };
  }, [ref]);
  return spans;
}

interface RailGeometry {
  n: number;
  place: RailPlace;
  max: number;
}

function rowAt(
  x: number,
  y: number,
  box: DOMRect,
  scroll: number,
  g: RailGeometry,
) {
  if (y < box.top || y > box.bottom) {
    return -1;
  }
  const top = box.top - scroll;
  return railAt(
    x,
    y,
    { top, bottom: top + g.place.slot * g.n, right: box.right },
    g.n,
  );
}

// 指を端の帯に止めたままでも送り続けるので、pointermove でなく requestAnimationFrame で送る。
function useAutoScroll(g: RailGeometry, onRow: (i: number) => void) {
  const [scroll, setScroll] = useState<number | null>(null);
  const liveRef = useRef({
    scroll: 0,
    x: 0,
    y: 0,
    box: null as DOMRect | null,
    frame: 0,
    last: 0,
  });
  const stop = () => {
    cancelAnimationFrame(liveRef.current.frame);
    liveRef.current.frame = 0;
  };
  useEffect(() => stop, []);
  const tick = (now: number) => {
    const l = liveRef.current;
    if (!l.box) {
      return;
    }
    const v = railScrollVelocity(
      l.y - l.box.top,
      l.box.height,
      l.scroll,
      g.max,
    );
    if (v === 0) {
      l.frame = 0;
      return;
    }
    const dt = l.last ? (now - l.last) / 1000 : 0;
    l.last = now;
    l.scroll = Math.max(0, Math.min(g.max, l.scroll + v * dt));
    setScroll(l.scroll);
    onRow(rowAt(l.x, l.y, l.box, l.scroll, g));
    l.frame = requestAnimationFrame(tick);
  };
  const follow = (x: number, y: number, box: DOMRect) => {
    const l = liveRef.current;
    Object.assign(l, { x, y, box });
    onRow(rowAt(x, y, box, l.scroll, g));
    if (l.frame) {
      return;
    }
    l.last = 0;
    l.frame = requestAnimationFrame(tick);
  };
  const begin = (from: number) => {
    liveRef.current.scroll = from;
    setScroll(from);
  };
  const end = () => {
    stop();
    liveRef.current.box = null;
    setScroll(null);
  };
  return { scroll, begin, follow, end };
}

function useRailPointer({
  g,
  index,
  onOpen,
  onGo,
}: Pick<RailProps, "index" | "onOpen" | "onGo"> & { g: RailGeometry }) {
  // pointerup のときに up が読む hover は、re-render を待たずに読めるよう touchRef にも持つ。
  const [hover, setHover] = useState<number | null>(null);
  const touchRef = useRef<number | null>(null);
  // 指を置いたまま rail が外れたとき（読み直して行が 1 つ以下になったなど）に、lane が開いたまま残らないようにする。
  useEffect(
    () => () => {
      onOpen(false);
    },
    [onOpen],
  );
  const point = (i: number | null) => {
    if (i === touchRef.current) {
      return;
    }
    touchRef.current = i;
    setHover(i);
  };
  const auto = useAutoScroll(g, point);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    onOpen(true);
    auto.begin(railScrollTo(g.place, g.n, index));
    auto.follow(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (touchRef.current === null) {
      return;
    }
    auto.follow(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
  };
  const close = () => {
    auto.end();
    point(null);
    onOpen(false);
  };
  const up = () => {
    const at = touchRef.current;
    close();
    const to = at === null ? null : railRelease(at, index);
    if (to !== null) {
      onGo(to);
    }
  };
  return { hover, scroll: auto.scroll, down, move, up, close };
}

export function Rail({ rows, index, laneRef, onOpen, onGo }: RailProps) {
  const t = useText();
  const n = rows.length;
  const spans = useRailFrame(laneRef);
  const place = spans
    ? railPlace(spans.frame, spans.lane, n)
    : { top: 0, height: 24 * n, slot: 24 };
  const g = { n, place, max: railScrollMax(place, n) };
  const { hover, scroll, down, move, up, close } = useRailPointer({
    g,
    index,
    onOpen,
    onGo,
  });
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      Home: 0,
      End: n - 1,
    }[e.key];
    if (to === undefined) {
      return;
    }
    e.preventDefault();
    onGo(Math.max(0, Math.min(n - 1, to)));
  };
  const shift = scroll ?? railScrollTo(place, n, index);
  return (
    <div
      className="rail"
      style={{ top: place.top, height: place.height }}
      role="slider"
      tabIndex={0}
      aria-label={t("rail.label")}
      aria-orientation="vertical"
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={index + 1}
      aria-valuetext={`${rows[index]?.label ?? ""} ${rows[index]?.a ?? ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={close}
      onKeyDown={key}
    >
      {rows.map((row, i) => (
        <div
          key={row.id}
          className={["slot", i === index && "cur", i === hover && "hov"]
            .filter(Boolean)
            .join(" ")}
          style={{
            height: place.slot,
            marginTop: i === 0 ? -shift : undefined,
          }}
        >
          <b>{row.label}</b>
          <span lang={BODY_LANG}>{row.a}</span>
          <em />
        </div>
      ))}
    </div>
  );
}

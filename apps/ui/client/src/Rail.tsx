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
import { railAt, railRelease, slotHeight } from "./stopPositions";
import { useText } from "./text";

interface RailProps {
  rows: Row[];
  index: number;
  laneRef: RefObject<HTMLDivElement | null>;
  onOpen: (open: boolean) => void;
  onGo: (index: number) => void;
}

function useClientHeight(ref: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const ro = new ResizeObserver(() => {
      setHeight(el.clientHeight);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [ref]);
  return height;
}

function useRailPointer({
  n,
  index,
  onOpen,
  onGo,
}: Pick<RailProps, "index" | "onOpen" | "onGo"> & { n: number }) {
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
    touchRef.current = i;
    setHover(i);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    onOpen(true);
    point(
      railAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), n),
    );
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (touchRef.current === null) {
      return;
    }
    const i = railAt(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect(),
      n,
    );
    if (i !== touchRef.current) {
      point(i);
    }
  };
  const close = () => {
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
  return { hover, down, move, up, close };
}

export function Rail({ rows, index, laneRef, onOpen, onGo }: RailProps) {
  const t = useText();
  const n = rows.length;
  const laneHeight = useClientHeight(laneRef);
  const { hover, down, move, up, close } = useRailPointer({
    n,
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
  const h = slotHeight(laneHeight, n);
  return (
    <div
      className="rail"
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
          style={{ height: h }}
        >
          <b>{row.label}</b>
          <span lang={BODY_LANG}>{row.a}</span>
          <em />
        </div>
      ))}
    </div>
  );
}

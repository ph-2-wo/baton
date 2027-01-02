import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { reducedMotion } from "./reducedMotion";
import { stopAt } from "./stopPositions";
import { useText } from "./text";

function useScrub(n: number, onPick: (index: number, jump: boolean) => void) {
  const scrubRef = useRef<{
    left: number;
    width: number;
    last: number;
    moved: boolean;
  } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    scrubRef.current = {
      left: r.left,
      width: r.width,
      last: stopAt(e.clientX, r.left, r.width, n),
      moved: false,
    };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = scrubRef.current;
    if (!s) {
      return;
    }
    const i = stopAt(e.clientX, s.left, s.width, n);
    if (i === s.last) {
      return;
    }
    s.last = i;
    s.moved = true;
    onPick(i, true);
  };
  const up = () => {
    const s = scrubRef.current;
    scrubRef.current = null;
    if (s && !s.moved) {
      onPick(s.last, reducedMotion());
    }
  };
  const cancel = () => {
    scrubRef.current = null;
  };
  return { down, move, up, cancel };
}

// CSSProperties にはカスタムプロパティのキーが無く、style に直接書くオブジェクトリテラルでは型エラーになる。
function cssVar(name: `--${string}`, value: number): CSSProperties {
  return { [name]: value };
}

export function Stops({
  marks,
  at,
  onPick,
}: {
  marks: boolean[];
  at: number;
  onPick: (index: number, jump: boolean) => void;
}) {
  const t = useText();
  const n = marks.length;
  const { down, move, up, cancel } = useScrub(n, onPick);
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: n - 1 }[
      e.key
    ];
    if (to === undefined) {
      return;
    }
    e.preventDefault();
    onPick(Math.max(0, Math.min(n - 1, to)), reducedMotion());
  };
  return (
    <div
      className="prog"
      style={cssVar("--n", n)}
      role="slider"
      tabIndex={0}
      aria-label={t("stops.label")}
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={at + 1}
      aria-valuetext={t(
        marks[at] ? "stops.positionChanged" : "stops.position",
        {
          at: at + 1,
          n,
        },
      )}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onKeyDown={key}
    >
      {marks.map((changed, k) => (
        <i
          // eslint-disable-next-line @eslint-react/no-array-index-key -- 止まる位置の点は、並びの位置がそのまま止まる位置で、状態を持たない。
          key={k}
          style={cssVar("--i", k)}
          className={
            [k <= at && "on", k === at && "cur", changed && "ch"]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
      ))}
    </div>
  );
}

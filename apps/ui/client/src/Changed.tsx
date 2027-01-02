import { History } from "lucide-react";
import {
  createElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { decodeOld } from "./changes";
import { reducedMotion } from "./reducedMotion";
import { followGrowth, scrollTopToReveal, type GrowthWatch } from "./reveal";
import { LANG, useText } from "./text";

const classes = (...names: unknown[]) =>
  names.filter((n) => typeof n === "string" && n !== "").join(" ");

// scrollIntoView を使わないのは、祖先のスクロールする要素も動かし、カードの束の横位置まで変えるため。
function reveal(body: HTMLElement, pressed: Element, box: Element) {
  const origin = body.getBoundingClientRect().top - body.scrollTop;
  const span = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - origin, bottom: r.bottom - origin };
  };
  const top = scrollTopToReveal(
    body.scrollTop,
    body.clientHeight,
    span(pressed),
    span(box),
  );
  if (top !== body.scrollTop) {
    body.scrollTo({ top, behavior: reducedMotion() ? "instant" : "smooth" });
  }
}

// ユーザーが本文を動かしたことを scroll イベントで見ないのは、scrollTo で送ったときにも scroll イベントが出るため。
const USER_MOVES = ["pointerdown", "wheel", "keydown"] as const;

function watchGrowth(body: HTMLElement, pressed: Element, box: HTMLElement) {
  const watch: GrowthWatch = {
    openedAt: performance.now(),
    height: box.getBoundingClientRect().height,
  };
  const observer = new ResizeObserver(() => {
    const height = box.getBoundingClientRect().height;
    const step = followGrowth(watch, performance.now(), height);
    watch.height = height;
    if (step === "stop") {
      stop();
    } else if (step === "reveal") {
      reveal(body, pressed, box);
    }
  });
  const stop = () => {
    observer.disconnect();
    for (const type of USER_MOVES) {
      body.removeEventListener(type, stop);
    }
  };
  observer.observe(box);
  for (const type of USER_MOVES) {
    body.addEventListener(type, stop, { passive: true });
  }
  return stop;
}

/**
 * pressed は、box を開く要素にする。
 * box が本文の scrollport より高いとき、pressed の上端が残る所で送りを止める。
 */
function useRevealOpened(
  open: boolean,
  pressed: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const b = box.current;
    const p = pressed.current;
    const body = b?.closest<HTMLElement>(".cb");
    if (!open || !b || !p || !body) {
      return;
    }
    reveal(body, p, b);
    return watchGrowth(body, p, b);
  }, [open, pressed, box]);
}

// data-own-press は、中で起きた click イベントで toggleOnOwnClick に開閉させない要素に付ける。
const OWN_PRESS = 'a, button, [role="button"], [data-own-press]';

// currentTarget の中の要素で起きた click イベントも、currentTarget の onClick に bubble する。
const isOwnClick = (e: MouseEvent) =>
  e.target instanceof Element &&
  e.target.closest(`${OWN_PRESS}, .xk, .xo`) === e.currentTarget &&
  (window.getSelection()?.toString() ?? "") === "";

function usePrevious<T extends HTMLElement>(panel: ReactNode | null) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const pressedRef = useRef<T>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useRevealOpened(open, pressedRef, boxRef);
  const toggle = () => {
    setOpen((o) => !o);
  };
  const toggleOnOwnClick = (e: MouseEvent) => {
    if (isOwnClick(e)) {
      toggle();
    }
  };
  return {
    pressedRef,
    toggleOnOwnClick,
    buttonProps: {
      lang: LANG,
      "aria-expanded": open,
      "aria-controls": open ? id : undefined,
      onClick: toggle,
    } as const,
    box:
      panel !== null && open ? (
        <div className="xo" id={id} ref={boxRef} onClick={toggleOnOwnClick}>
          {panel}
        </div>
      ) : null,
  };
}

/**
 * .xt の button を置くのは、host はフォーカスを受けず、onClick だけではキーボードと assistive technology で開閉できないため。
 * inside でないとき box を host の次に置くのは、p の content model が phrasing content で、p の中に div を置けないため。
 */
export function Pressable({
  tag,
  props,
  inside,
  label,
  panel,
  children,
}: {
  tag: string;
  props: Record<string, unknown>;
  inside: boolean;
  label: string;
  panel: ReactNode | null;
  children: ReactNode;
}) {
  const { pressedRef, toggleOnOwnClick, buttonProps, box } = usePrevious(panel);
  const pressable = panel !== null;
  const host = createElement(
    tag,
    {
      ...props,
      ref: pressedRef,
      className: classes(props.className, "xb", pressable && "xk"),
      onClick: pressable ? toggleOnOwnClick : undefined,
    },
    pressable && (
      <button
        type="button"
        className="xt"
        aria-label={label}
        {...buttonProps}
      />
    ),
    children,
    inside ? box : null,
  );
  return inside ? (
    host
  ) : (
    <>
      {host}
      {box}
    </>
  );
}

export function WithPreviousButton({
  label,
  panel,
  children,
}: {
  label: string;
  panel: ReactNode;
  children: ReactNode;
}) {
  const { pressedRef, buttonProps, box } =
    usePrevious<HTMLButtonElement>(panel);
  return (
    <>
      <div className="xb">
        {children}
        <button
          type="button"
          ref={pressedRef}
          className="ccbtn xbtn"
          aria-label={label}
          {...buttonProps}
        >
          <History strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
      {box}
    </>
  );
}

export function GoneButton({
  label,
  panel,
  children,
}: {
  label: string;
  panel: ReactNode;
  children: ReactNode;
}) {
  const { pressedRef, buttonProps, box } =
    usePrevious<HTMLButtonElement>(panel);
  return (
    <>
      <button
        type="button"
        ref={pressedRef}
        className="ptomb"
        aria-label={label}
        {...buttonProps}
      >
        {children}
      </button>
      {box}
    </>
  );
}

/** dataChange と dataOld は、changes.ts の remarkChanges が付ける。 */
export function Block({
  tag,
  node,
  inside,
  props,
  children,
}: {
  tag: string;
  node: { properties?: Record<string, unknown> } | undefined;
  inside: boolean;
  props: Record<string, unknown>;
  children: ReactNode;
}) {
  const t = useText();
  const { "data-change": _change, "data-old": _old, ...rest } = props;
  const changed = node?.properties?.dataChange !== undefined;
  const old = changed ? decodeOld(node.properties?.dataOld) : [];
  if (!changed) {
    return createElement(tag, rest, children);
  }
  const panel =
    old.length === 0 ? null : (
      <>
        {old.map((s, i) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- 前のバージョンの文と語の並び（data-old から読んだもの）は、後から変わらない。
          <p key={i}>
            {s.parts.map((p, k) =>
              // eslint-disable-next-line @eslint-react/no-array-index-key -- 上と同じ理由。
              p.struck ? <s key={k}>{p.text}</s> : p.text,
            )}
          </p>
        ))}
      </>
    );
  return (
    <Pressable
      tag={tag}
      props={rest}
      inside={inside}
      label={t("changed.previousSentence")}
      panel={panel}
    >
      {children}
    </Pressable>
  );
}

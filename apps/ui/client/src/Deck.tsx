import useEmblaCarousel from "embla-carousel-react";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import {
  clearsSelection,
  createHoldGuard,
  selectionPlace,
  startsDrag,
  type Rect,
} from "./deckGuard";
import { SCROLLABLE, useFrozenWheel } from "./deckWheel";
import { reducedMotion } from "./reducedMotion";
import { keptStop } from "./stopPositions";
import { EDITABLE } from "./wide";

function selectionRects(root: HTMLElement): Rect[] | null {
  const sel = getSelection();
  const scope = root.closest(".lane") ?? root;
  if (
    !sel ||
    sel.isCollapsed ||
    sel.rangeCount === 0 ||
    !scope.contains(sel.anchorNode)
  ) {
    return null;
  }
  return Array.from(sel.getRangeAt(0).getClientRects());
}

function dragsDeck(
  api: { rootNode: () => HTMLElement; containerNode: () => HTMLElement },
  evt: MouseEvent | TouchEvent,
): boolean {
  if (!("touches" in evt)) {
    // wheel-gestures は、ホイールを container node への mousedown として dispatch するので、isTrusted が false になる。
    return !evt.isTrusted && evt.target === api.containerNode();
  }
  const scrollable =
    evt.target instanceof Element ? evt.target.closest(SCROLLABLE) : null;
  if (scrollable && scrollable.scrollWidth > scrollable.clientWidth) {
    return false;
  }
  if (evt.target instanceof Element && evt.target.closest(EDITABLE)) {
    return true;
  }
  const p = evt.touches[0];
  if (p === undefined) {
    return false;
  }
  const place = selectionPlace(
    p.clientX,
    p.clientY,
    selectionRects(api.rootNode()),
  );
  if (!startsDrag(place)) {
    return false;
  }
  if (clearsSelection(place)) {
    getSelection()?.removeAllRanges();
  }
  return true;
}

// long press の後の touchmove を watchDrag で止められないのは、Embla が watchDrag を touchstart のときにしか呼ばないため。
// そこで root node の capture で touchmove を受け、Embla の event listener に届く前に stopPropagation する。
function guardHold(root: HTMLElement): () => void {
  const guard = createHoldGuard();
  const start = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) {
      guard.touchStart(e.touches.length, t.clientX, t.clientY);
    }
  };
  const move = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t && guard.touchMove(t.clientX, t.clientY)) {
      e.stopPropagation();
    }
  };
  const end = (e: TouchEvent) => {
    guard.touchEnd(e.touches.length);
  };
  const cancel = () => {
    guard.touchCancel();
  };
  const opts = { passive: true, capture: true } as const;
  root.addEventListener("touchstart", start, opts);
  root.addEventListener("touchmove", move, opts);
  root.addEventListener("touchend", end, opts);
  root.addEventListener("touchcancel", cancel, opts);
  return () => {
    guard.touchCancel();
    root.removeEventListener("touchstart", start, opts);
    root.removeEventListener("touchmove", move, opts);
    root.removeEventListener("touchend", end, opts);
    root.removeEventListener("touchcancel", cancel, opts);
  };
}

// .tomb はスライドでないので、.tomb にフォーカスが入っても、Embla の SlideFocus は root node の scrollLeft を 0 に戻さない。
// followTombFocus が戻さないと、Tab キーで .tomb に入ると root node が横にスクロールし、表示が selectedScrollSnap とずれる。
function followTombFocus(
  root: HTMLElement,
  api: {
    slideNodes: () => HTMLElement[];
    scrollTo: (index: number, jump: boolean) => void;
  },
): () => void {
  const onFocusIn = (e: FocusEvent) => {
    const tomb = e.target instanceof Element ? e.target.closest(".tomb") : null;
    if (!tomb) {
      return;
    }
    root.scrollLeft = 0;
    const before = api
      .slideNodes()
      .filter(
        (n) =>
          n.compareDocumentPosition(tomb) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).length;
    api.scrollTo(Math.max(0, before - 1), true);
  };
  root.addEventListener("focusin", onFocusIn);
  return () => {
    root.removeEventListener("focusin", onFocusIn);
  };
}

// keepSnaps にするのは、既定の trimSnaps が末尾の scroll snap をまとめ、scroll snap の数が .card の数より少なくなるため。
const OPTIONS = {
  align: "start",
  containScroll: "keepSnaps",
  watchDrag: dragsDeck,
  // DeckNodes.tsx の .tombs を slide にしないのは、1回の scrollTo で .card から次の .card へ進むため。
  slides: ":scope > .card",
  dragFree: true,
} as const;

// Embla の DragHandler.up は、dragFree のとき、勢いの行き先へ target を動かしてから pointerUp を emit する。
// pointerUp の直後に scrollTo.distance(0, true) で、その行き先から最寄りの scroll snap への差だけ target を足す。
// この順番に頼るので、Embla を上げるときは DragHandler.up の順番を確かめる。
// api.scrollTo を使わないのは、それが速さと摩擦を既定に戻し、離したときの勢いを捨てるため。
// internalEngine() は、reInit で engine が作り直されるので、処理の中で毎回呼ぶ。
function retargetOnRelease(api: DeckApi): () => void {
  return () => {
    api.internalEngine().scrollTo.distance(0, true);
  };
}

export interface DeckHandle {
  scrollTo: (index: number, jump: boolean) => void;
  scrollBy: (by: number) => void;
  // スライドの並びが次に変わったときに出すスライドを、data-key で決める。
  // null なら、出していたスライドか、その前の近いスライドにする。
  keep: (key: string | null) => void;
}

type DragApi = Parameters<typeof dragsDeck>[0];

type DeckApi = NonNullable<ReturnType<typeof useEmblaCarousel>[1]>;

const slideKeys = (api: DeckApi): string[] =>
  api.slideNodes().map((n) => n.dataset.key ?? "");

function handleOf(
  api: DeckApi | undefined,
  wantRef: RefObject<string | null>,
): DeckHandle {
  return {
    keep: (key) => {
      wantRef.current = key;
    },
    scrollTo: (index, jump) => api?.scrollTo(index, jump),
    scrollBy: (by) => {
      if (!api) {
        return;
      }
      const last = api.scrollSnapList().length - 1;
      api.scrollTo(
        Math.max(0, Math.min(last, api.selectedScrollSnap() + by)),
        reducedMotion(),
      );
    },
  };
}

// options が変わると embla-carousel-react が reInit して startIndex へ移るので、最初の start だけを使う。
function useDeckOptions(start: number, frozenRef: RefObject<boolean>) {
  const [options] = useState(() => ({
    ...OPTIONS,
    watchDrag: (api: DragApi, e: MouseEvent | TouchEvent) =>
      !frozenRef.current && dragsDeck(api, e),
    startIndex: start,
  }));
  return options;
}

interface DeckProps {
  children: ReactNode;
  start: number;
  onSelect: (index: number) => void;
  frozen?: boolean;
  // wheelTarget の有無は、マウントの間は変えない。
  wheelTarget?: RefObject<HTMLElement | null> | undefined;
  ref?: Ref<DeckHandle>;
}

export function Deck({
  children,
  start,
  onSelect,
  frozen = false,
  wheelTarget,
  ref: handle,
}: DeckProps) {
  const { frozenRef, plugins } = useFrozenWheel(frozen, wheelTarget);
  const options = useDeckOptions(start, frozenRef);
  const [ref, api] = useEmblaCarousel(options, plugins);
  const select = useEffectEvent(onSelect);
  const wantRef = useRef<string | null>(null);
  useImperativeHandle(handle, () => handleOf(api, wantRef), [api]);
  useEffect(() => {
    if (!api) {
      return;
    }
    const root = api.rootNode();
    let keys = slideKeys(api);
    let shown = keys[options.startIndex] ?? "";
    wantRef.current = shown;
    const report = () => {
      select(Math.max(0, keys.indexOf(shown)));
    };
    // Deck が display:none になると、ResizeObserver で見る container と各 slide の幅が 0 になり、Embla は reInit する。
    // 幅が 0 の間は scroll snap が 1 つになるので、selectedScrollSnap() は 0 を返す。
    // 見えたときの reInit も 0 を引き継ぎ、隠れたまま作った Deck では startIndex が効かない。
    // なので、幅が 0 の間は、shown も keys も変えない。
    const isHidden = () => root.clientWidth === 0;
    const onSelectSnap = () => {
      if (!isHidden()) {
        shown = keys[api.selectedScrollSnap()] ?? "";
        wantRef.current = shown;
      }
      report();
    };
    // container の子要素が変わると、Embla は reInit し、前の selectedScrollSnap() を保つ。
    const reInit = () => {
      if (!isHidden()) {
        const want = wantRef.current;
        const after = slideKeys(api);
        const to = keptStop({ want, shown, before: keys, after });
        keys = after;
        if (to !== api.selectedScrollSnap()) {
          api.scrollTo(to, true);
        }
        shown = keys[to] ?? "";
        // scrollTo は select を emit し、onSelectSnap が wantRef を出したスライドに変えるので、戻す。
        wantRef.current = want;
      }
      report();
    };
    const unfollow = followTombFocus(root, api);
    const unguard = guardHold(root);
    const retarget = retargetOnRelease(api);
    report();
    api
      .on("select", onSelectSnap)
      .on("reInit", reInit)
      .on("pointerUp", retarget);
    return () => {
      unfollow();
      unguard();
      api
        .off("select", onSelectSnap)
        .off("reInit", reInit)
        .off("pointerUp", retarget);
    };
  }, [api, options]);
  return (
    <div className="deck" ref={ref}>
      <div className="cards">{children}</div>
    </div>
  );
}

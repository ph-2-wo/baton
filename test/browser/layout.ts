// SCROLLERS の要素は横にスクロールする scroll container なので、中身より狭くてよい。
const SCROLLERS = ".tbl, .vers, .mermaid";

// 座標の小数のずれを Problem に数えないよう、1px までの差は許す。
const TOLERANCE = 1;

export interface Problem {
  kind: "overflow" | "too-wide-in-scroller" | "overlap";
  at: string;
  px: number;
}

// nameOf の返す名前に textContent の先頭を入れるのは、Problem の at から、その要素を探すため。
function nameOf(el: Element): string {
  const cls = [...el.classList].map((c) => `.${c}`).join("");
  const text = el.textContent.trim().slice(0, 16);
  return `${el.tagName.toLowerCase()}${cls}${text ? ` "${text}"` : ""}`;
}

const ownsText = (el: Element) =>
  [...el.childNodes].some(
    (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
  );

// text-overflow: ellipsis の要素を数えないのは、切れて収まっているため。
export function overflows(root: Element): Problem[] {
  return [root, ...root.querySelectorAll("*")].flatMap((el): Problem[] => {
    if (
      el.matches(SCROLLERS) ||
      getComputedStyle(el).textOverflow === "ellipsis"
    ) {
      return [];
    }
    const px = el.scrollWidth - el.clientWidth;
    return px > TOLERANCE ? [{ kind: "overflow", at: nameOf(el), px }] : [];
  });
}

export function tooWideInScrollers(root: Element): Problem[] {
  return [...root.querySelectorAll(SCROLLERS)].flatMap((box) =>
    [...box.querySelectorAll("*")].flatMap((el): Problem[] => {
      if (!ownsText(el)) {
        return [];
      }
      const px = el.getBoundingClientRect().width - box.clientWidth;
      return px > TOLERANCE
        ? [
            {
              kind: "too-wide-in-scroller",
              at: nameOf(el),
              px: Math.round(px * 10) / 10,
            },
          ]
        : [];
    }),
  );
}

export function overlaps(root: Element): Problem[] {
  const placed = [...root.querySelectorAll("*")].filter(
    (el) =>
      getComputedStyle(el).position === "absolute" &&
      el.textContent.trim() !== "",
  );
  const out: Problem[] = [];
  for (const [i, a] of placed.entries()) {
    for (const b of placed.slice(i + 1)) {
      if (a.parentElement !== b.parentElement) {
        continue;
      }
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > TOLERANCE && h > TOLERANCE) {
        out.push({
          kind: "overlap",
          at: `${nameOf(a)} × ${nameOf(b)}`,
          px: Math.round(w * 10) / 10,
        });
      }
    }
  }
  return out;
}

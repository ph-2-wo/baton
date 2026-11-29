// VerticalSpan の top と bottom は、どちらも scroll container を scrollTop 0 まで戻したときの上端からの距離。
export interface VerticalSpan {
  top: number;
  bottom: number;
}

export function scrollTopToReveal(
  scrollTop: number,
  viewHeight: number,
  pressed: VerticalSpan,
  box: VerticalSpan,
): number {
  // pressed.top を上限にするのは pressed を scrollport から出さないためで、scrollTop を下限にするのは戻すと下に開いた box が隠れるため。
  const fits = box.bottom - viewHeight;
  return Math.max(scrollTop, Math.min(fits, pressed.top));
}

// FOLLOW_MS を短くしすぎないのは、Mermaid.tsx の図は、mermaid をまだ import() していなければ、import() から始まるため。
export const FOLLOW_MS = 5000;

export interface GrowthWatch {
  openedAt: number;
  height: number;
}

export function followGrowth(
  watch: GrowthWatch,
  now: number,
  height: number,
): "stop" | "reveal" | "keep" {
  if (now - watch.openedAt >= FOLLOW_MS) {
    return "stop";
  }
  return height > watch.height ? "reveal" : "keep";
}

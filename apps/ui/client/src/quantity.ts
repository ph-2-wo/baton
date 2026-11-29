import { itemAt } from "../../../../shared/diff";

// MAX_TICKS は、barScale が返す ticks の length でなく、ticks.length - 1 の上限。
export const MAX_TICKS = 4;

export function barScale(values: readonly number[]): {
  top: number;
  ticks: number[];
} {
  const max = Math.max(0, ...values);
  if (max === 0) {
    return { top: 1, ticks: [0, 1] };
  }
  const step = niceStep(max / MAX_TICKS);
  const n = Math.ceil(max / step - 1e-9);
  const ticks = Array.from({ length: n + 1 }, (_, i) => round(i * step));
  return { top: itemAt(ticks, n), ticks };
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) {
    if (m * p >= raw - 1e-12 * p) {
      return round(m * p);
    }
  }
  return round(10 * p);
}

// 0.1 + 0.2 のような浮動小数の端数を落とす。
const round = (v: number) => Number(v.toPrecision(12));

export const formatValue = (v: number) => v.toLocaleString("en");

export const formatTick = (v: number) =>
  v.toLocaleString("en", { notation: "compact" });

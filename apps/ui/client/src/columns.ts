// ratios は画像ごとの 高さ / 幅。
// 列の幅が同じ前提でだけ、ratios の和が列の高さの比になる。
// 画像の間の隙間と caption の高さは、その比に入らない。
export function fillColumns(ratios: readonly number[], count = 2): number[][] {
  const cols = Array.from({ length: count }, () => ({
    height: 0,
    items: [] as number[],
  }));
  for (const [i, r] of ratios.entries()) {
    const low = cols.reduce((a, c) => (c.height < a.height ? c : a));
    low.items.push(i);
    low.height += r;
  }
  return cols.map((c) => c.items);
}

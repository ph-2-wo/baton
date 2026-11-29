// mermaid の SVG は幅が 100% で、img として読むと大きさが決まらないので、outermost svg element に width と height を書く。
// svg には、XMLSerializer が出した、XML として読めて属性が二重引用符で outermost svg element が自己終了でない文字列を渡す。
// mermaid.render が返す文字列は HTML の構文で書かれ、XML として読めないことがあるので、そのまま渡さない。
export function sizedSvg(svg: string, width: number, height: number): string {
  return svg.replace(/<svg\b[^>]*>/u, (tag) => {
    const attrs = tag
      .slice("<svg".length, -1)
      .replaceAll(/\s(?:width|height)="[^"]*"/gu, "")
      .replace(/(\sstyle="[^"]*?)max-width:[^;"]*;?/u, "$1");
    const rest = attrs.endsWith("/") ? attrs.slice(0, -1).trimEnd() : attrs;
    const ns = /\sxmlns="/u.test(rest)
      ? ""
      : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg width="${width}" height="${height}"${ns}${rest}>`;
  });
}

// data: の URL にするのは、画面の CSP の img-src が 'self' と data: だけを許し、blob: を読めないため。
// CSP は apps/ui/src/headers.ts にある。
export function svgUrl(svg: string, width: number, height: number): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sizedSvg(svg, width, height))}`;
}

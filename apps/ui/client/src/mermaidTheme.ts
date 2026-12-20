// 色の値は styles.css の変数（--surface・--muted など）の写し。
// mermaid の themeVariables は var() を読めず、色の値から濃淡を計算するので、値で書く。
// 変えるときは両方を変える。
interface Palette {
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  line: string;
}

const LIGHT: Palette = {
  bg: "#f2f3ef",
  surface: "#ffffff",
  fg: "#1b201d",
  muted: "#5f6964",
  line: "#d7dbd5",
};

const DARK: Palette = {
  bg: "#111513",
  surface: "#1a1f1c",
  fg: "#e6eae7",
  muted: "#9aa49f",
  line: "#2c3430",
};

// styles.css の :lang(ja) の --f-body の写し。
const FONT = '"Hiragino Sans", "Noto Sans JP", system-ui, sans-serif';

export function mermaidTheme(dark: boolean) {
  const p = dark ? DARK : LIGHT;
  return {
    theme: "base" as const,
    themeVariables: {
      fontFamily: FONT,
      background: p.surface,
      primaryColor: p.surface,
      primaryTextColor: p.fg,
      primaryBorderColor: p.muted,
      secondaryColor: p.bg,
      tertiaryColor: p.surface,
      mainBkg: p.surface,
      nodeBorder: p.muted,
      lineColor: p.muted,
      textColor: p.fg,
      titleColor: p.fg,
      clusterBkg: p.bg,
      clusterBorder: p.line,
      edgeLabelBackground: p.surface,
      actorBkg: p.surface,
      actorBorder: p.muted,
      actorTextColor: p.fg,
      signalColor: p.muted,
      signalTextColor: p.fg,
    },
    // !important は、mermaid が themeVariables から作る CSS に勝たせるため。
    themeCSS: [
      ".node .label-container{filter:none !important}",
      `.cluster rect{rx:12px;ry:12px;filter:none !important;fill:${p.bg};stroke:${p.line};stroke-width:1px}`,
      `.cluster-label span,.cluster-label text{fill:${p.muted};color:${p.muted}}`,
      ".flowchart-link,.edgePath path.path{stroke-width:1.5px}",
      `.edgeLabel,.edgeLabel p,.edgeLabel span{background-color:${p.surface} !important;color:${p.muted} !important}`,
      `.edgeLabel rect{fill:${p.surface};opacity:1}`,
    ].join(""),
    flowchart: { curve: "basis" as const },
  };
}

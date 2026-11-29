// 色の値は styles.css の変数（--del・--del-bg など）の写し。
// mermaid の classDef は var() を読めない（構文の誤りになる）ので値で書く。
// 変えるときは両方を変える。
import { TONES, type Tone } from "../../../../shared/tone";

const LIGHT: Record<Tone, string> = {
  problem: "fill:#f7e0dc,stroke:#a3362b,stroke-width:3px,color:#1b201d",
  key: "fill:#f5e8d6,stroke:#94580f,stroke-width:1.5px,color:#1b201d",
  ok: "fill:#dcf1e3,stroke:#1f7a46,stroke-width:1.5px,color:#1b201d",
  unknown:
    "fill:#ffffff,stroke:#5f6964,stroke-width:1.5px,stroke-dasharray:4 3,color:#1b201d",
};

const DARK: Record<Tone, string> = {
  problem: "fill:#3a1f1b,stroke:#f0968a,stroke-width:3px,color:#e6eae7",
  key: "fill:#3a2d1c,stroke:#e2a95c,stroke-width:1.5px,color:#e6eae7",
  ok: "fill:#173324,stroke:#7fd39d,stroke-width:1.5px,color:#e6eae7",
  unknown:
    "fill:#1a1f1c,stroke:#9aa49f,stroke-width:1.5px,stroke-dasharray:4 3,color:#e6eae7",
};

// SURFACE は、styles.css の --surface の値の写し。
const SURFACE = { light: "#ffffff", dark: "#1a1f1c" };

// Quantity.tsx の TONE_ICON と同じ lucide のアイコンの中身の写し。
// アイコンは、triangle-alert・star・circle-check・circle-question-mark。
// 写した元は、lucide-react の dist/esm/icons/<名前>.mjs の node（viewBox 0 0 24 24）。
// lucide-react を上げて形が変わったら、ここも合わせる。
const ICON_SHAPES: Record<Tone, string[]> = {
  problem: [
    'path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"',
    'path d="M12 9v4"',
    'path d="M12 17h.01"',
  ],
  key: [
    'path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"',
  ],
  ok: ['circle cx="12" cy="12" r="10"', 'path d="m16 9-5.5 5.5L8 12"'],
  unknown: [
    'circle cx="12" cy="12" r="10"',
    'path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"',
    'path d="M12 17h.01"',
  ],
};

const MARK_RADIUS = 10;
const MARK_ICON = 16;
const MARK_INSET = 2;
const MARK_EDGE = 2;

// mermaid が描いた SVG の node は、`<g class="node default ..." transform="translate(x, y)">`。
// その直下に、`<rect class="basic label-container" x y>` がある。
// class には tone のほかに、エージェントが付けた class も並ぶことがある（`node default problem foo`）。
const BOX_NODE =
  /(<g class="node default([^"]*)"[^>]*? transform="translate\((-?[\d.]+),\s*(-?[\d.]+)\)"[^>]*>)(<rect\b[^>]+\bclass="basic label-container"[^>]*>(?:<\/rect>)?)/gu;

// tone が2つあれば、mermaid の classDef と同じく後の方が勝つ。
function toneOf(classes: string): Tone | undefined {
  return classes
    .split(/\s+/u)
    .findLast((c): c is Tone => (TONES as readonly string[]).includes(c));
}

// mermaid が classDef から作る !important の CSS が、.tone-mark の stroke・fill を上書きする。
// unknown の stroke-dasharray も、.tone-mark に継承される。
// なので、toneMark が作る要素の style に !important で値を持たせる。
function toneMark(
  tone: Tone,
  cx: number,
  cy: number,
  color: string,
  surface: string,
): string {
  const style = `fill:none !important;stroke:${color} !important;stroke-width:2px !important;stroke-dasharray:none !important`;
  const shapes = ICON_SHAPES[tone]
    .map((s) => `<${s} style="${style}"/>`)
    .join("");
  return (
    `<g class="tone-mark"><circle cx="${cx}" cy="${cy}" r="${MARK_RADIUS}" style="fill:${surface} !important;stroke:none !important"/>` +
    `<svg x="${cx - MARK_ICON / 2}" y="${cy - MARK_ICON / 2}" width="${MARK_ICON}" height="${MARK_ICON}" viewBox="0 0 24 24" style="background:none" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg></g>`
  );
}

// DOM に触れず、文字列の置き換えだけで行う（foreignObject の <br> で DOMParser が壊れる）。
export function withToneMarks(svg: string, dark: boolean): string {
  const defs = dark ? DARK : LIGHT;
  const surface = dark ? SURFACE.dark : SURFACE.light;
  let minLeft = Infinity;
  let minTop = Infinity;
  const marked = svg.replaceAll(
    BOX_NODE,
    (m, g: string, classes: string, tx: string, ty: string, rect: string) => {
      const tone = toneOf(classes);
      if (tone === undefined) {
        return m;
      }
      const x = /\sx="(-?[\d.]+)"/u.exec(rect)?.[1];
      const y = /\sy="(-?[\d.]+)"/u.exec(rect)?.[1];
      const color = /stroke:(#[0-9a-f]+)/iu.exec(defs[tone])?.[1];
      if (x === undefined || y === undefined || color === undefined) {
        return g + rect;
      }
      const cx = Number(x) + MARK_INSET;
      const cy = Number(y) + MARK_INSET;
      minLeft = Math.min(minLeft, Number(tx) + cx - MARK_RADIUS);
      minTop = Math.min(minTop, Number(ty) + cy - MARK_RADIUS);
      return g + rect + toneMark(tone, cx, cy, color, surface);
    },
  );
  return minLeft === Infinity ? svg : growViewBox(marked, minLeft, minTop);
}

function growViewBox(svg: string, minLeft: number, minTop: number): string {
  return svg.replace(/<svg\b[^>]*>/u, (open) => {
    const vb = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/u.exec(open);
    if (!vb) {
      return open;
    }
    const [vx, vy, vw, vh] = vb.slice(1).map(Number);
    if (
      vx === undefined ||
      vy === undefined ||
      vw === undefined ||
      vh === undefined
    ) {
      return open;
    }
    const growX = Math.max(0, Math.ceil(vx - (minLeft - MARK_EDGE)));
    const growY = Math.max(0, Math.ceil(vy - (minTop - MARK_EDGE)));
    if (growX === 0 && growY === 0) {
      return open;
    }
    return open
      .replace(
        vb[0],
        `viewBox="${vx - growX} ${vy - growY} ${vw + growX} ${vh + growY}"`,
      )
      .replace(
        /max-width:\s*([\d.]+)px/u,
        (_m, w: string) => `max-width: ${Number(w) + growX}px`,
      );
  });
}

const TONE_USE = new RegExp(String.raw`:::(${TONES.join("|")})(?![\w-])`, "u");

// TONE_USE に当たらない code を変えずに返すのは、classDef を書けない種類の mermaid の図に classDef を足すと、その図が描けなくなるため。
export function withToneClasses(code: string, dark: boolean): string {
  if (!TONE_USE.test(code)) {
    return code;
  }
  const defs = dark ? DARK : LIGHT;
  return `${code.trimEnd()}\n${TONES.map((t) => `  classDef ${t} ${defs[t]}`).join("\n")}\n`;
}

// mermaid は大きいので、図があるときだけ import() で読む。
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type MouseEvent,
} from "react";
import { mermaidTheme } from "./mermaidTheme";
import { withSubgraphOrder } from "./subgraphOrder";
import { useText } from "./text";
import { withToneClasses, withToneMarks } from "./tone";
import { svgUrl } from "./zoomSvg";
import { ZoomHint } from "./ZoomHint";

export interface ZoomItem {
  src: string;
  alt: string;
  width: number;
  height: number;
  // figure は、useZoomViewer.ts が、透明な所のある mermaid の SVG に styles.css の --surface の背景を敷くのに使う。
  figure?: true;
}
export type ZoomOpen = (items: ZoomItem[], index: number) => void;
export const ZoomContext = createContext<ZoomOpen>(() => {
  // ZoomContext の Provider は Screen.tsx にしか無いので、既定値は何もしない。
});

interface MermaidApi {
  mermaid: typeof import("mermaid").default;
  dark: boolean;
}
let loading: Promise<MermaidApi> | null = null;
let seq = 0;

async function importMermaid(): Promise<MermaidApi> {
  try {
    const { default: mermaid } = await import("mermaid");
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    // suppressErrorRendering が無いと、parse か draw に失敗した mermaid.render は「Syntax error」の図を body に残す。
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      ...mermaidTheme(dark),
      suppressErrorRendering: true,
    });
    return { mermaid, dark };
  } catch (e) {
    loading = null;
    throw e;
  }
}

function loadMermaid(): Promise<MermaidApi> {
  loading ??= importMermaid();
  return loading;
}

export function Mermaid({ code }: { code: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const zoom = useContext(ZoomContext);
  const t = useText();
  useEffect(() => {
    let alive = true;
    const draw = async () => {
      try {
        const { mermaid, dark } = await loadMermaid();
        const r = await mermaid.render(
          `mmd-${++seq}`,
          withToneClasses(withSubgraphOrder(code), dark),
        );
        // mermaid は node の rect に rx を付けないので、mermaid.render の後に足す。
        if (alive) {
          setSvg(
            withToneMarks(
              r.svg.replaceAll(
                '<rect class="basic label-container"',
                '<rect rx="8" ry="8" class="basic label-container"',
              ),
              dark,
            ),
          );
        }
      } catch (e) {
        console.error("mermaid", e);
      }
    };
    void draw();
    return () => {
      alive = false;
    };
  }, [code]);
  if (svg === null) {
    return <pre className="mermaid">{code}</pre>;
  }
  const open = (e: MouseEvent<HTMLDivElement>) => {
    // 拡大のアイコンも svg なので、図の svg だけを探す。
    const el = e.currentTarget.querySelector<SVGSVGElement>(".mermaid > svg");
    if (!el) {
      return;
    }
    const vb = el.viewBox.baseVal;
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- viewBox 属性の無い svg でも落ちないよう、型が null を含まない baseVal も確かめる。
    const size = vb?.width
      ? { width: vb.width, height: vb.height }
      : { width: el.clientWidth, height: el.clientHeight };
    zoom(
      [
        {
          // mermaid.render が返した svg の文字列は HTML の書き方で <br> を閉じないので、画像として XML で読むと失敗する。
          src: svgUrl(
            new XMLSerializer().serializeToString(el),
            size.width,
            size.height,
          ),
          alt: t("mermaid.alt"),
          figure: true,
          ...size,
        },
      ],
      0,
    );
  };
  return (
    <div className="fig" data-own-press onClick={open}>
      {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- mermaid の securityLevel "strict" が消毒した SVG に、tone の印として決まった形を足すだけ（tone.ts）。 */}
      <div className="mermaid" dangerouslySetInnerHTML={{ __html: svg }} />
      <ZoomHint label={t("mermaid.zoom")} />
    </div>
  );
}

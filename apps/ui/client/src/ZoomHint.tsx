import { Maximize2 } from "lucide-react";
import { LANG } from "./text";

// onClick を付けないのは、押した操作が、全画面を開く図・画像の要素（Mermaid.tsx・Images.tsx）に伝わるため。
export function ZoomHint({ label }: { label: string }) {
  return (
    <button type="button" className="zoomhint" lang={LANG} aria-label={label}>
      <Maximize2 strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

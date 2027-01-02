// onGo に setIndex をそのまま渡すのは、useScreenPlace.ts の go の処理を写すと、テストがテストの中の処理を確かめることになるため。
import { useState } from "react";
import { Lane } from "../../apps/ui/client/src/Lane";
import { useScreen } from "../../apps/ui/client/src/queries";
import { decisionRows, requestRows } from "../../apps/ui/client/src/rows";

const noSheet = () => {
  // コメントとバージョンのシートは、Lane の外が出すので、ここでは開かない。
};

export function LaneHost({
  start = 0,
  hiddenAtFirst = false,
  tab = "decisions",
}: {
  start?: number;
  hiddenAtFirst?: boolean;
  tab?: "decisions" | "requests";
}) {
  const { data } = useScreen("s1", "open");
  const [index, setIndex] = useState(start);
  const [hidden, setHidden] = useState(hiddenAtFirst);
  const [single, setSingle] = useState(false);
  if (!data) {
    return null;
  }
  const all = tab === "requests" ? requestRows(data) : decisionRows(data);
  const rows = single ? all.slice(0, 1) : all;
  return (
    <>
      <div>
        <button
          type="button"
          onClick={() => {
            setHidden((h) => !h);
          }}
        >
          {hidden ? "列を見せる" : "列を隠す"}
        </button>
        <button
          type="button"
          onClick={() => {
            setSingle((s) => !s);
          }}
        >
          {single ? "行を戻す" : "行を1つにする"}
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", height: 560 }}>
        <Lane
          rows={rows}
          picks={{}}
          index={index}
          hidden={hidden}
          sessionId="s1"
          scope="open"
          onGo={setIndex}
          onComment={noSheet}
          onVersions={noSheet}
        />
      </div>
    </>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, type SetURLSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import {
  decisionRows,
  followRow,
  openingPlace,
  requestRows,
  rowIndex,
  urlTab,
  type Opening,
  type Row,
  type Tab,
  urlPlace,
} from "./rows";

type Lanes = Record<Tab, Row[]>;

function placeParams(
  p: URLSearchParams,
  t: Tab,
  rows: readonly Row[],
  id: string,
) {
  const next = new URLSearchParams(p);
  if (t === "R") {
    next.set("tab", "requests");
  } else {
    next.delete("tab");
  }
  const { at, kind } = urlPlace(rows, id);
  for (const [name, value] of [
    ["at", at],
    ["kind", kind],
  ] as const) {
    if (value) {
      next.set(name, value);
    } else {
      next.delete(name);
    }
  }
  return next;
}

// followRow に変わる前の lanes が要るので、place には at を決めたときの lanes も持つ。
// refetch で lanes が変わったら、古い at で render しないよう、effect でなく render の中で at を置き直す。
function useFollowedPlace(lanes: Lanes, start: Opening["at"]) {
  const [place, setPlace] = useState(() => ({ lanes, at: start }));
  let at = place.at;
  if (place.lanes !== lanes) {
    at = {
      A: followRow(place.lanes.A, lanes.A, place.at.A),
      R: followRow(place.lanes.R, lanes.R, place.at.R),
    };
    setPlace({ lanes, at });
  }
  return [at, setPlace] as const;
}

// remember が URL に書くまで opening.tab を使うのは、opening.tab のタブを最初の render から開いた状態で作るため。
function useUrlPlace(
  lanes: Lanes,
  opening: Opening,
  params: URLSearchParams,
  setParams: SetURLSearchParams,
) {
  const [written, setWritten] = useState(!opening.fresh);
  const tab: Tab = written ? urlTab(params) : opening.tab;
  const remember = useCallback(
    (t: Tab, id: string) => {
      setParams((p) => placeParams(p, t, lanes[t], id), { replace: true });
    },
    [lanes, setParams],
  );
  // placed を見てから setWritten するのは、setParams が router を通り、params が変わるのが後の render になるため。
  const placed = params.has("tab") || params.has("at");
  useEffect(() => {
    if (written) {
      return;
    }
    const id = opening.at[opening.tab];
    if (id && !placed) {
      remember(opening.tab, id);
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 開いた所が URL（外の状態）に載った（または書く所が無い）ので、タブの正本を URL に移し、開いた後に1回だけ通る。
    setWritten(true);
  }, [written, placed, opening, remember]);
  return { tab, remember };
}

export function useScreenPlace(data: ScreenPayload, scope: ScreenScope) {
  const [params, setParams] = useSearchParams();
  const lanes = useMemo(
    () => ({ A: decisionRows(data), R: requestRows(data) }),
    [data],
  );
  // opening を useState の初期値で決めるのは、最初の render から opening.at の行を出し、refetch で opening を計算し直さないため。
  const [opening] = useState(() => openingPlace(lanes, scope, params));
  const [at, setPlace] = useFollowedPlace(lanes, opening.at);
  const { tab, remember } = useUrlPlace(lanes, opening, params, setParams);
  const go = useCallback(
    (t: Tab, i: number) => {
      const rows = lanes[t];
      const k = Math.max(0, Math.min(rows.length - 1, i));
      const { id } = itemAt(rows, k);
      setPlace((p) => ({ ...p, at: { ...p.at, [t]: id } }));
      remember(t, id);
    },
    [lanes, remember, setPlace],
  );
  const index = { A: rowIndex(lanes.A, at.A), R: rowIndex(lanes.R, at.R) };
  return { lanes, tab, index, go, remember };
}

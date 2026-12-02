import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, type SetURLSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { keepRow, useLiveLanes } from "./keptRows";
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

// 画面が隠れた回数と、タブを替えた回数の和を返す。
function useLeaveCount(tab: Tab) {
  const [hidden, setHidden] = useState(0);
  const [switched, setSwitched] = useState({ tab, count: 0 });
  if (switched.tab !== tab) {
    setSwitched({ tab, count: switched.count + 1 });
  }
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        setHidden((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);
  return hidden + switched.count + (switched.tab === tab ? 0 : 1);
}

// left は、画面が隠れた回数とタブを替えた回数の和で、at を決めた後に行を離れたかを、place の left と比べて見分ける。
// readAt は TanStack Query の dataUpdatedAt で、読み直した中身が前と同じで lanes が変わらなくても変わる。
// readAt を見るのは、そのときも、離れた後の残した行を外すため。
// followRow と keepRow に、前に出していた並びが要るので、place には、出していた並び shown と、それを作った lanes を持つ。
// refetch で lanes が変わったら、古い at で render しないよう、effect でなく render の中で at を置き直す。
function useFollowedPlace(
  lanes: Lanes,
  readAt: number,
  opening: Opening,
  tab: Tab,
) {
  const left = useLeaveCount(tab);
  const [place, setPlace] = useState(() => ({
    lanes,
    readAt,
    shown: lanes,
    at: opening.at,
    left,
  }));
  if (place.lanes === lanes && place.readAt === readAt) {
    return [place.shown, place.at, setPlace] as const;
  }
  const keep = (t: Tab) => t === tab && place.left === left;
  const shown = {
    A: keep("A") ? keepRow(place.shown.A, lanes.A, place.at.A) : lanes.A,
    R: keep("R") ? keepRow(place.shown.R, lanes.R, place.at.R) : lanes.R,
  };
  const at = {
    A: followRow(place.shown.A, shown.A, place.at.A),
    R: followRow(place.shown.R, shown.R, place.at.R),
  };
  setPlace({ lanes, readAt, shown, at, left });
  return [shown, at, setPlace] as const;
}

function useDropKept(
  lanes: Lanes,
  shown: Lanes,
  at: Record<Tab, string>,
  setPlace: ReturnType<typeof useFollowedPlace>[2],
  rememberIn: (rows: readonly Row[], t: Tab, id: string) => void,
) {
  return useCallback(
    (t: Tab) => {
      const id = followRow(shown[t], lanes[t], at[t]);
      setPlace((p) => ({
        ...p,
        shown: { ...p.shown, [t]: lanes[t] },
        at: { ...p.at, [t]: id },
      }));
      rememberIn(lanes[t], t, id);
    },
    [lanes, shown, at, setPlace, rememberIn],
  );
}

// remember が URL に書くまで opening.tab を使うのは、opening.tab のタブを最初の render から開いた状態で作るため。
function useUrlPlace(
  opening: Opening & { lanes: Lanes },
  params: URLSearchParams,
  setParams: SetURLSearchParams,
) {
  const [written, setWritten] = useState(!opening.fresh);
  const tab: Tab = written ? urlTab(params) : opening.tab;
  const rememberIn = useCallback(
    (rows: readonly Row[], t: Tab, id: string) => {
      setParams((p) => placeParams(p, t, rows, id), { replace: true });
    },
    [setParams],
  );
  // placed を見てから setWritten するのは、setParams が router を通り、params が変わるのが後の render になるため。
  const placed = params.has("tab") || params.has("at");
  useEffect(() => {
    if (written) {
      return;
    }
    const id = opening.at[opening.tab];
    if (id && !placed) {
      rememberIn(opening.lanes[opening.tab], opening.tab, id);
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 開いた所が URL（外の状態）に載った（または書く所が無い）ので、タブの正本を URL に移し、開いた後に1回だけ通る。
    setWritten(true);
  }, [written, placed, opening, rememberIn]);
  return { tab, rememberIn };
}

export function useScreenPlace(
  sessionId: string,
  data: ScreenPayload,
  readAt: number,
  scope: ScreenScope,
) {
  const [params, setParams] = useSearchParams();
  const lanes = useMemo(
    () => ({ A: decisionRows(data), R: requestRows(data) }),
    [data],
  );
  // opening を useState の初期値で決めるのは、最初の render から opening.at の行を出し、refetch で opening を計算し直さないため。
  const [opening] = useState(() => ({
    ...openingPlace(lanes, scope, params),
    lanes,
  }));
  const { tab, rememberIn } = useUrlPlace(opening, params, setParams);
  const [shown, at, setPlace] = useFollowedPlace(lanes, readAt, opening, tab);
  const remember = useCallback(
    (t: Tab, id: string) => {
      rememberIn(shown[t], t, id);
    },
    [shown, rememberIn],
  );
  const go = useCallback(
    (t: Tab, i: number) => {
      const rows = shown[t];
      const k = Math.max(0, Math.min(rows.length - 1, i));
      const { id } = itemAt(rows, k);
      setPlace((p) => ({ ...p, at: { ...p.at, [t]: id } }));
      remember(t, id);
    },
    [shown, remember, setPlace],
  );
  const dropKept = useDropKept(lanes, shown, at, setPlace, rememberIn);
  const index = { A: rowIndex(shown.A, at.A), R: rowIndex(shown.R, at.R) };
  const live = useLiveLanes(sessionId, scope, shown);
  return { lanes: live, tab, index, go, remember, dropKept };
}

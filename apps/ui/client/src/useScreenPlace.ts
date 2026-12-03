import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, type SetURLSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { keepRows, replacedIds, useLiveLanes } from "./keptRows";
import {
  countHide,
  countLeave,
  forgetPressed,
  lastReadStart,
  lastStay,
  leaveCount,
  pressedRows,
} from "./leaves";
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

function useCountHidden() {
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        countHide();
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);
}

// setQueryData だけの変化で leaveCount まで進めると、隠れているあいだに返った useChoice の応答で countLeave が打ち消される。
const nextLeft = (
  left: number,
  read: { seq?: number; left?: number },
  seq: number | undefined,
) => (read.seq === seq ? left : Math.max(read.left ?? leaveCount(), left));

function keptLanes(
  place: { shown: Lanes; at: Record<Tab, string> },
  lanes: Lanes,
  keep: (t: Tab) => boolean,
  pressed: ReadonlySet<string>,
): Lanes {
  const replaced = replacedIds([...lanes.A, ...lanes.R]);
  const answered = [...pressed].filter((id) => !replaced.has(id));
  const kept = (t: Tab) =>
    keepRows(
      place.shown[t],
      lanes[t],
      keep(t) ? [place.at[t], ...answered] : answered,
    );
  return { A: kept("A"), R: kept("R") };
}

// read.at は TanStack Query の dataUpdatedAt で、読み直した ScreenPayload が前と同じで lanes が変わらなくても変わる。
// read.at を見るのは、そのときも、countLeave の後に、keepRow が残した行を外すため。
// place.left は、読み込みが返ったときでなく始めたときの leaveCount にする。
// countLeave の前に始めた読み込みを、countLeave の後の読み込みとしないため。
// followRow と keepRow に、前に出していた並びが要るので、place に shown と lanes を持つ。
// refetch で lanes が変わったら、古い at で render しないよう、effect でなく render の中で at を置き直す。
function useFollowedPlace(
  lanes: Lanes,
  read: { at: number; seq?: number; left?: number },
  opening: Opening,
  tab: Tab,
  pressed: ReadonlySet<string>,
) {
  useCountHidden();
  const [place, setPlace] = useState(() => ({
    lanes,
    readAt: read.at,
    shown: lanes,
    at: opening.at,
    seq: read.seq,
    left: read.left ?? leaveCount(),
  }));
  if (place.lanes === lanes && place.readAt === read.at) {
    return [place.shown, place.at, setPlace] as const;
  }
  // stayHere の後の setQueryData で place.left を進めないので、stayHere のときの leaveCount を lastStay から足す。
  const left = Math.max(place.left, lastStay());
  const keep = (t: Tab) => t === tab && left === leaveCount();
  const shown = keptLanes(place, lanes, keep, pressed);
  const at = {
    A: followRow(place.shown.A, shown.A, place.at.A),
    R: followRow(place.shown.R, shown.R, place.at.R),
  };
  setPlace({
    lanes,
    readAt: read.at,
    shown,
    at,
    seq: read.seq,
    left: nextLeft(left, read, place.seq),
  });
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
      const rest = shown[t].filter((r) => r.id !== at[t]);
      const rows = rest.length ? rest : lanes[t];
      const id = followRow(shown[t], rows, at[t]);
      setPlace((p) => ({
        ...p,
        shown: { ...p.shown, [t]: rows },
        at: { ...p.at, [t]: id },
      }));
      rememberIn(rows, t, id);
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
      if (t !== tab) {
        countLeave();
      }
      setParams((p) => placeParams(p, t, rows, id), { replace: true });
    },
    [tab, setParams],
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

function useGo(
  shown: Lanes,
  setPlace: ReturnType<typeof useFollowedPlace>[2],
  rememberIn: (rows: readonly Row[], t: Tab, id: string) => void,
) {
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
  return { remember, go };
}

// pressedRows は module の state で、作り直した useScreenPlace にも残るので、place と一緒に捨てる。
function usePressedRows(sessionId: string, scope: ScreenScope) {
  useEffect(
    () => () => {
      forgetPressed(sessionId, scope);
    },
    [sessionId, scope],
  );
  return pressedRows(sessionId, scope);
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
  const read = { at: readAt, ...lastReadStart(sessionId, scope) };
  const pressed = usePressedRows(sessionId, scope);
  const [shown, at, setPlace] = useFollowedPlace(
    lanes,
    read,
    opening,
    tab,
    pressed,
  );
  const { remember, go } = useGo(shown, setPlace, rememberIn);
  const dropKept = useDropKept(lanes, shown, at, setPlace, rememberIn);
  const index = { A: rowIndex(shown.A, at.A), R: rowIndex(shown.R, at.R) };
  const live = useLiveLanes(sessionId, scope, shown);
  return { lanes: live, tab, index, go, remember, dropKept };
}

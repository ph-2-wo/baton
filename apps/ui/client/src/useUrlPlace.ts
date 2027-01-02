import { useCallback, useEffect } from "react";
import { useSearchParams } from "react-router";
import { countLeave } from "./leaves";
import {
  placedInUrl,
  urlPlace,
  urlTab,
  type Opening,
  type Row,
  type Tab,
} from "./rows";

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
  next.delete("version");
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

// rememberIn が URL に書くまで opening.tab を使うのは、最初の render から opening.tab のタブを開いて描くため。
export function useUrlPlace(
  opened: {
    opening: Opening & { lanes: Record<Tab, Row[]> };
    written: boolean;
  } | null,
  markWritten: () => void,
) {
  const [params, setParams] = useSearchParams();
  const tab: Tab | null =
    opened && (opened.written ? urlTab(params) : opened.opening.tab);
  const rememberIn = useCallback(
    (rows: readonly Row[], t: Tab, id: string) => {
      if (t !== tab) {
        countLeave();
      }
      setParams((p) => placeParams(p, t, rows, id), { replace: true });
    },
    [tab, setParams],
  );
  // placed を見てから markWritten を呼ぶのは、setParams が router を通り、params が変わるのが後の render になるため。
  const placed = placedInUrl(params);
  const opening = opened?.opening;
  const written = opened?.written ?? true;
  useEffect(() => {
    if (opening === undefined || written) {
      return;
    }
    const id = opening.at[opening.tab];
    if (id && !placed) {
      rememberIn(opening.lanes[opening.tab], opening.tab, id);
      return;
    }
    markWritten();
  }, [written, placed, opening, rememberIn, markWritten]);
  return { tab, rememberIn };
}

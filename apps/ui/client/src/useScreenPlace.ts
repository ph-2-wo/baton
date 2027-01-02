import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { useKeyedState } from "./keyedState";
import { keepRows, replacedIds, useLiveLanes } from "./keptRows";
import {
  countHide,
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
  type Opening,
  type Row,
  type Tab,
} from "./rows";
import { useUrlPlace } from "./useUrlPlace";
import { withPick, type VersionPick, type VersionPicks } from "./versionPick";

type Lanes = Record<Tab, Row[]>;

export interface PlaceSource {
  key: string;
  sessionId: string;
  scope: ScreenScope;
  data: ScreenPayload;
  readAt: number;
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

interface Followed {
  lanes: Lanes;
  readAt: number;
  shown: Lanes;
  at: Record<Tab, string>;
  seq: number | undefined;
  left: number;
}

interface Placed {
  opening: Opening & { lanes: Lanes };
  written: boolean;
  picks: VersionPicks;
  followed: Followed;
}

type Update = (f: (p: Placed) => Placed) => void;

interface Opened {
  source: PlaceSource;
  lanes: Lanes;
}

interface Read {
  at: number;
  seq?: number;
  left?: number;
}

const readOf = (source: PlaceSource): Read => ({
  at: source.readAt,
  ...lastReadStart(source.sessionId, source.scope),
});

// opening を key ごとの最初の中身で決めるのは、最初の render から opening.at の行を出し、refetch で opening を計算し直さないため。
function initialPlace(
  { source, lanes }: Opened,
  params: URLSearchParams,
): Placed {
  const opening = { ...openingPlace(lanes, source.scope, params), lanes };
  const read = readOf(source);
  return {
    opening,
    written: !opening.fresh,
    picks: opening.picks,
    followed: {
      lanes,
      readAt: read.at,
      shown: lanes,
      at: opening.at,
      seq: read.seq,
      left: read.left ?? leaveCount(),
    },
  };
}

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

// read.at は TanStack Query の dataUpdatedAt で、lanes が変わらない refetch でも変わる。
// followNow が read.at を見るのは、そのときも countLeave の後に keptLanes が残した行を外すため。
// left は、refetch が返ったときでなく始めたときの leaveCount にする。
// countLeave の前に始めた refetch を、countLeave の後の refetch と見なさないため。
function follow(
  place: Followed,
  lanes: Lanes,
  read: Read,
  tab: Tab,
  pressed: ReadonlySet<string>,
): Followed {
  // stayHere の後の setQueryData で place.left を進めないので、stayHere のときの leaveCount を lastStay から足す。
  const left = Math.max(place.left, lastStay());
  const keep = (t: Tab) => t === tab && left === leaveCount();
  const shown = keptLanes(place, lanes, keep, pressed);
  return {
    lanes,
    readAt: read.at,
    shown,
    at: {
      A: followRow(place.shown.A, shown.A, place.at.A),
      R: followRow(place.shown.R, shown.R, place.at.R),
    },
    seq: read.seq,
    left: nextLeft(left, read, place.seq),
  };
}

// refetch で lanes が変わったら、古い at で render しないよう、effect でなく render の中で at を置き直す。
function followNow(
  placed: Placed,
  { source, lanes }: Opened,
  tab: Tab,
  pressed: ReadonlySet<string>,
  update: Update,
): Placed {
  const { followed } = placed;
  if (followed.lanes === lanes && followed.readAt === source.readAt) {
    return placed;
  }
  const next = follow(followed, lanes, readOf(source), tab, pressed);
  update((p) => ({ ...p, followed: next }));
  return { ...placed, followed: next };
}

const NOTHING_PRESSED: ReadonlySet<string> = new Set();

// pressedRows は module の state で、key が変わっても残るので、位置と一緒に捨てる。
function usePressedRows(source: PlaceSource | null) {
  const key = source?.key;
  const sessionId = source?.sessionId;
  const scope = source?.scope;
  useEffect(
    () => () => {
      if (sessionId !== undefined && scope !== undefined) {
        forgetPressed(sessionId, scope);
      }
    },
    [key, sessionId, scope],
  );
  return source ? pressedRows(source.sessionId, source.scope) : NOTHING_PRESSED;
}

function withoutRow(shown: Row[], lane: Row[], id: string) {
  const rest = shown.filter((r) => r.id !== id);
  const rows = rest.length ? rest : lane;
  return { rows, id: followRow(shown, rows, id) };
}

const placedAt = (
  p: Placed,
  t: Tab,
  id: string,
  shown: Lanes = p.followed.shown,
): Placed => ({
  ...p,
  followed: { ...p.followed, shown, at: { ...p.followed.at, [t]: id } },
});

// go の pick は、undefined なら、移る先の行の picks を変えない。
function placeMoves(
  lanes: Lanes,
  { picks, followed: { shown, at } }: Placed,
  update: Update,
  rememberIn: (rows: readonly Row[], t: Tab, id: string) => void,
) {
  const remember = (t: Tab, id: string) => {
    rememberIn(shown[t], t, id);
  };
  return {
    remember,
    go: (t: Tab, i: number, pick?: VersionPick | null) => {
      const last = shown[t].length - 1;
      const { id } = itemAt(shown[t], Math.max(0, Math.min(last, i)));
      update((p) => {
        const moved = placedAt(p, t, id);
        return pick === undefined
          ? moved
          : { ...moved, picks: withPick(p.picks, id, pick) };
      });
      remember(t, id);
    },
    pickVersion: (t: Tab, pick: VersionPick | null) => {
      const id = at[t];
      update((p) => ({ ...p, picks: withPick(p.picks, id, pick) }));
      if (pick?.view !== picks[id]?.view) {
        remember(t, id);
      }
    },
    dropKept: (t: Tab) => {
      const { rows, id } = withoutRow(shown[t], lanes[t], at[t]);
      update((p) => placedAt(p, t, id, { ...p.followed.shown, [t]: rows }));
      rememberIn(rows, t, id);
    },
  };
}

function useOpened(source: PlaceSource | null): Opened | null {
  const data = source?.data;
  const lanes = useMemo(
    () => data && { A: decisionRows(data), R: requestRows(data) },
    [data],
  );
  return source && lanes ? { source, lanes } : null;
}

export function useScreenPlace(source: PlaceSource | null) {
  useCountHidden();
  const [params] = useSearchParams();
  const opened = useOpened(source);
  const [stored, update] = useKeyedState(
    opened && {
      key: opened.source.key,
      init: () => initialPlace(opened, params),
    },
  );
  const markWritten = useCallback(() => {
    update((p) => ({ ...p, written: true }));
  }, [update]);
  const { tab, rememberIn } = useUrlPlace(stored, markWritten);
  const pressed = usePressedRows(source);
  const now =
    stored && opened && tab
      ? {
          ...opened,
          tab,
          placed: followNow(stored, opened, tab, pressed, update),
        }
      : null;
  const live = useLiveLanes(
    now && { ...now.source, shown: now.placed.followed.shown },
  );
  if (!now || !live) {
    return null;
  }
  const { shown, at } = now.placed.followed;
  return {
    lanes: live,
    tab: now.tab,
    picks: now.placed.picks,
    index: { A: rowIndex(shown.A, at.A), R: rowIndex(shown.R, at.R) },
    ...placeMoves(now.lanes, now.placed, update, rememberIn),
  };
}

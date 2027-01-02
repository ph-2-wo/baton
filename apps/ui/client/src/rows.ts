import type {
  ScreenAction,
  ScreenData,
  ScreenRequest,
  ScreenScope,
} from "../../../../shared/model/responses";
import { itemAt } from "../../../../shared/diff";
import type { Level } from "../../../../shared/model/limits";
import type { ItemKind } from "./api";
import { viewPick, type VersionPick, type VersionPicks } from "./versionPick";

export type Forecast =
  { kind: "levels"; ok: Level; need: Level } | { kind: "report" } | null;

// gone は、keepRow が、読み直した並びに無い行を残したときに true。
export type Row = (
  | {
      kind: "action";
      id: string;
      label: string;
      forecast: Forecast;
      q: string;
      a: string;
      item: ScreenAction;
      cards: Record<number, string>;
    }
  | {
      kind: "request";
      id: string;
      label: string;
      forecast: Forecast;
      q: string;
      a: string;
      item: ScreenRequest;
      cards: Record<number, string>;
    }
  | {
      kind: "empty";
      id: "";
      label: string;
      forecast: null;
      q: "";
      a: "";
      item: null;
      cards: Record<number, string>;
    }
) & { gone?: true };

export type ItemRow = Exclude<Row, { kind: "empty" }>;

export const seqLabel = (seq: number): string => `N${seq}`;

export const itemRowId = (kind: ItemKind, seq: number): string =>
  `${kind}-${seq}`;

const emptyRow = (label: string): Row => ({
  kind: "empty",
  id: "",
  label,
  forecast: null,
  q: "",
  a: "",
  item: null,
  cards: {},
});

export const EMPTY_ROW = emptyRow("");

// seq のバージョンの中身を読めていないあいだ、row の代わりに出す。
export const unreadRow = (row: ItemRow, seq: number): Row => ({
  ...emptyRow(seqLabel(seq)),
  ...(row.gone ? { gone: true } : {}),
});

export const actionRow = (a: ScreenAction): ItemRow => ({
  kind: "action",
  id: itemRowId("action", a.seq),
  label: seqLabel(a.seq),
  forecast: { kind: "levels", ok: a.ok_forecast, need: a.need_forecast },
  q: a.question ?? "",
  a: a.title,
  item: a,
  cards: Object.fromEntries(a.cards.map((c) => [c.card_id, c.label ?? ""])),
});

export const requestRow = (q: ScreenRequest): ItemRow => ({
  kind: "request",
  id: itemRowId("request", q.seq),
  label: seqLabel(q.seq),
  forecast: q.type === "report" ? { kind: "report" } : null,
  q: q.question ?? "",
  a: q.title,
  item: q,
  cards: Object.fromEntries(q.cards.map((c) => [c.card_id, c.label ?? ""])),
});

const isReport = (q: ScreenRequest): boolean => q.type === "report";

// item_kind ごとに seq を振っていた頃の items テーブルの行では、ここで返す action と report の Row の label が重なる。
// そのため、Row は label でなく id で指す。
export function decisionRows(d: ScreenData): Row[] {
  const rows: Row[] = [
    ...d.actions.map(actionRow),
    ...d.requests.filter(isReport).map(requestRow),
  ];
  if (!rows.length) {
    return [EMPTY_ROW];
  }
  const at = (r: Row) => r.item?.created_at ?? "";
  const rank = (r: Row) => (r.kind === "action" ? 0 : 1);
  return rows.sort((x, y) => {
    if (at(x) < at(y)) {
      return -1;
    }
    if (at(x) > at(y)) {
      return 1;
    }
    return rank(x) - rank(y);
  });
}

export function requestRows(d: ScreenData): Row[] {
  const rows = d.requests.filter((q) => !isReport(q)).map(requestRow);
  return rows.length ? rows : [EMPTY_ROW];
}

export function laneOpenCount(rows: Row[]): number {
  return openCount(rows.flatMap((r) => (r.item ? [r.item] : [])));
}

export const isSeenVersion = (item: ScreenAction | ScreenRequest): boolean =>
  item.seen_through !== null && item.seen_through >= item.seq;

export function followRow(
  before: readonly Row[],
  after: readonly Row[],
  id: string,
): string {
  const kept = new Set(after.map((r) => r.id));
  if (kept.has(id)) {
    return id;
  }
  const at = before.findIndex((r) => r.id === id);
  if (at !== -1) {
    const next = before.slice(at + 1).find((r) => kept.has(r.id));
    if (next) {
      return next.id;
    }
    const prev = before.slice(0, at).findLast((r) => kept.has(r.id));
    if (prev) {
      return prev.id;
    }
  }
  return itemAt(after, 0).id;
}

export function rowHolding(
  rows: readonly Row[],
  kind: ItemKind,
  seq: number,
): Row | undefined {
  const same = rows.filter((r) => r.kind === kind);
  return (
    same.find((r) => r.item?.seq === seq) ??
    same.find((r) => r.item?.chain.includes(seq))
  );
}

export const rowIndex = (rows: readonly Row[], id: string): number =>
  Math.max(
    0,
    rows.findIndex((r) => r.id === id),
  );

function openCount(
  items: { editable: boolean; current: { kind: string | null } | null }[],
): number {
  return items.filter((x) => x.editable && !x.current?.kind).length;
}

export type Tab = "A" | "R";

export function urlScope(url: URLSearchParams): ScreenScope | null {
  const raw = url.get("scope");
  return raw === "open" || raw === "all" ? raw : null;
}

export const placedInUrl = (url: URLSearchParams): boolean =>
  url.has("tab") || url.has("at");

export const urlTab = (url: URLSearchParams): Tab =>
  url.get("tab") === "requests" ? "R" : "A";

function tabStart(rows: Row[], scope: ScreenScope): number {
  if (scope === "all") {
    return rows.reduce(
      (b, r, i) =>
        r.item && r.item.created_at >= (itemAt(rows, b).item?.created_at ?? "")
          ? i
          : b,
      0,
    );
  }
  return Math.max(
    0,
    rows.findIndex((r) => r.item !== null && !isSeenVersion(r.item)),
  );
}

function newestTab(lanes: Record<Tab, Row[]>): Tab {
  let best: { tab: Tab; at: string } = { tab: "A", at: "" };
  for (const tab of ["A", "R"] as const) {
    for (const r of lanes[tab]) {
      if (r.item && r.item.created_at > best.at) {
        best = { tab, at: r.item.created_at };
      }
    }
  }
  return best.tab;
}

// fresh は、URL に tab と at が無かったときに true で、useScreenPlace.ts が Opening を URL に書くかを決めるのに使う。
export interface Opening {
  tab: Tab;
  at: Record<Tab, string>;
  picks: VersionPicks;
  fresh: boolean;
}

export function openingPlace(
  lanes: Record<Tab, Row[]>,
  scope: ScreenScope,
  url: URLSearchParams,
): Opening {
  const at = {
    A: itemAt(lanes.A, tabStart(lanes.A, scope)).id,
    R: itemAt(lanes.R, tabStart(lanes.R, scope)).id,
  };
  if (!placedInUrl(url)) {
    return { tab: newestTab(lanes), at, picks: {}, fresh: true };
  }
  const tab = urlTab(url);
  let picks: VersionPicks = {};
  if (url.get("at")) {
    const row = urlRow(lanes[tab], url);
    at[tab] = itemAt(lanes[tab], rowIndex(lanes[tab], row?.id ?? "")).id;
    const pick = row && urlPick(row, url.get("version"));
    picks = pick ? { [row.id]: pick } : {};
  }
  return { tab, at, picks, fresh: false };
}

export function urlPlace(
  rows: readonly Row[],
  id: string,
): { at: string; kind: "action" | "request" | null } {
  const row = rows.find((r) => r.id === id);
  if (row === undefined || row.kind === "empty") {
    return { at: "", kind: null };
  }
  const shared = rows.some((r) => r !== row && r.label === row.label);
  return { at: row.label, kind: shared ? row.kind : null };
}

function urlRow(rows: readonly Row[], url: URLSearchParams): Row | undefined {
  const at = url.get("at");
  const kind = url.get("kind");
  const ofKind = rows.filter(
    (r) => r.kind !== "empty" && (kind === null || r.kind === kind),
  );
  return (
    ofKind.find((r) => r.label === at) ??
    ofKind.find((r) => r.item?.chain.some((s) => seqLabel(s) === at))
  );
}

function urlPick(row: Row, version: string | null): VersionPick | null {
  const seq = row.item?.chain.find((s) => seqLabel(s) === version);
  return row.item && seq !== undefined ? viewPick(row.item, seq) : null;
}

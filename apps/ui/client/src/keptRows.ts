import {
  queryOptions,
  skipToken,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import type {
  ScreenAction,
  ScreenRequest,
  ScreenScope,
} from "../../../../shared/model/responses";
import type { ItemKind } from "./api";
import {
  chainComments,
  withComments,
  type CommentsUpdate,
} from "./chainComments";
import { itemRowId, type Row, type Tab } from "./rows";

function keepRow(before: readonly Row[], after: Row[], id: string): Row[] {
  const at = before.findIndex((r) => r.id === id);
  const kept = before[at];
  if (kept?.item == null || after.some((r) => r.id === id)) {
    return after;
  }
  const rows = after.filter((r) => r.item !== null);
  const prev = before
    .slice(0, at)
    .findLast((r) => rows.some((x) => x.id === r.id));
  const k =
    prev === undefined ? 0 : rows.findIndex((r) => r.id === prev.id) + 1;
  return [...rows.slice(0, k), { ...kept, gone: true }, ...rows.slice(k)];
}

export const keepRows = (
  before: readonly Row[],
  after: Row[],
  ids: Iterable<string>,
): Row[] => [...ids].reduce((rows, id) => keepRow(before, rows, id), after);

export const replacedIds = (rows: readonly Row[]): ReadonlySet<string> =>
  new Set(
    rows.flatMap((r) =>
      r.kind === "empty" || r.item.replaces_seq === null
        ? []
        : [itemRowId(r.kind, r.item.replaces_seq)],
    ),
  );

// keepRow が残した行の item を、行の種類と seq ごとに持つ表。
// 残した行の item は、読み直した screenQuery の中身に無いので、楽観的更新と応答の値はこの表に入る。
interface KeptItems {
  action: Readonly<Record<number, ScreenAction>>;
  request: Readonly<Record<number, ScreenRequest>>;
}

const NO_KEPT_ITEMS: KeptItems = { action: {}, request: {} };

// queryKey[0] を queries.ts の SCREEN_KEY にしない。
// invalidateQueries の [SCREEN_KEY] に、queryFn の無いこの query を当てないため。
const keptQuery = (sessionId: string, scope: ScreenScope) =>
  queryOptions<KeptItems>({
    queryKey: ["kept-rows", sessionId, scope],
    queryFn: skipToken,
    staleTime: Infinity,
  });

function liveRow(row: Row, kept: KeptItems): Row {
  if (row.gone !== true || row.kind === "empty") {
    return row;
  }
  if (row.kind === "action") {
    const item = kept.action[row.item.seq];
    return item ? { ...row, item } : row;
  }
  const item = kept.request[row.item.seq];
  return item ? { ...row, item } : row;
}

function keptItemsOf(rows: readonly Row[], prev: KeptItems): KeptItems {
  const next: {
    action: Record<number, ScreenAction>;
    request: Record<number, ScreenRequest>;
  } = { action: {}, request: {} };
  for (const r of rows) {
    if (r.gone !== true || r.kind === "empty") {
      continue;
    }
    if (r.kind === "action") {
      next.action[r.item.seq] = prev.action[r.item.seq] ?? r.item;
    } else {
      next.request[r.item.seq] = prev.request[r.item.seq] ?? r.item;
    }
  }
  return next;
}

const liveRows = (rows: Row[], kept: KeptItems) =>
  rows.some((r) => r.gone) ? rows.map((r) => liveRow(r, kept)) : rows;

// 残した行の item を keptQuery の表に入れ、表の item で出す。
// 表に入れるのは effect なので、残した最初の render は、残す前の item で出す。
export function useLiveLanes(
  placed: {
    sessionId: string;
    scope: ScreenScope;
    shown: Record<Tab, Row[]>;
  } | null,
) {
  const qc = useQueryClient();
  const sessionId = placed?.sessionId;
  const scope = placed?.scope;
  const shown = placed?.shown;
  // placed が null のあいだも useQuery は呼ぶので、仮の queryKey を渡す。
  // そのあいだの kept は使わない。
  const { data: kept = NO_KEPT_ITEMS } = useQuery(
    keptQuery(sessionId ?? "", scope ?? "open"),
  );
  useEffect(() => {
    if (sessionId === undefined || scope === undefined || !shown) {
      return;
    }
    qc.setQueryData(keptQuery(sessionId, scope).queryKey, (prev) =>
      keptItemsOf([...shown.A, ...shown.R], prev ?? NO_KEPT_ITEMS),
    );
  }, [qc, sessionId, scope, shown]);
  return useMemo(
    () =>
      shown ? { A: liveRows(shown.A, kept), R: liveRows(shown.R, kept) } : null,
    [shown, kept],
  );
}

const mapComments = <T extends ScreenAction | ScreenRequest>(
  items: Readonly<Record<number, T>>,
  seq: number,
  f: CommentsUpdate,
): Record<number, T> =>
  Object.fromEntries(
    Object.values(items).map((i) => [i.seq, withComments(i, seq, f)]),
  );

// 表に無い item は読まず、書かない。
export function keptCache(
  qc: QueryClient,
  sessionId: string,
  scope: ScreenScope,
) {
  const { queryKey: key } = keptQuery(sessionId, scope);
  return {
    readComments: ({ kind, seq }: { kind: ItemKind; seq: number }) =>
      chainComments(Object.values(qc.getQueryData(key)?.[kind] ?? {}), seq),
    updateComments: (
      { kind, seq }: { kind: ItemKind; seq: number },
      f: CommentsUpdate,
    ) =>
      qc.setQueryData(key, (k) => {
        if (k === undefined) {
          return k;
        }
        return kind === "action"
          ? { ...k, action: mapComments(k.action, seq, f) }
          : { ...k, request: mapComments(k.request, seq, f) };
      }),
    readAction: (seq: number) => qc.getQueryData(key)?.action[seq],
    readRequest: (seq: number) => qc.getQueryData(key)?.request[seq],
    updateAction: (seq: number, f: (a: ScreenAction) => ScreenAction) =>
      qc.setQueryData(key, (k) => {
        const a = k?.action[seq];
        return k && a ? { ...k, action: { ...k.action, [seq]: f(a) } } : k;
      }),
    updateRequest: (seq: number, f: (q: ScreenRequest) => ScreenRequest) =>
      qc.setQueryData(key, (k) => {
        const q = k?.request[seq];
        return k && q ? { ...k, request: { ...k.request, [seq]: f(q) } } : k;
      }),
  };
}

import { cardContent, cardName, type CardContent } from "../model/card";
import type { RemovedCardRef, ScreenHistory } from "../model/responses";
import type { Statement } from "./db";
import { HISTORY, type HistoryKind } from "./history";
import { selectionSql, type Selection } from "./selection";

// chainCte が SQL に埋めるのは、HISTORY の固定の文字列と、selectionSql が返す sql だけにする。
function chainCte(kind: HistoryKind, sel: { sql: string }): string {
  const { items, itemKind } = HISTORY[kind];
  return `WITH RECURSIVE chain(top, id, prev, depth) AS (
            SELECT i.id, i.id, i.replaces_id, 0 FROM ${items} i
            WHERE i.session_id = ? AND i.item_kind = ${itemKind} AND i.id IN (${sel.sql})
            UNION ALL
            SELECT c.top, i.id, i.replaces_id, c.depth + 1 FROM ${items} i
            JOIN chain c ON i.id = c.prev
          )`;
}

const chainSeqs = (items: string) =>
  `JOIN ${items} t ON t.id = c.top JOIN ${items} v ON v.id = c.id`;

export interface ChainRow {
  top: number;
  seq: number;
  depth: number;
  key: string | null;
  card_id: number | null;
  body: string | null;
}

// onlyRemoved を WHERE でなく cards の LEFT JOIN の ON に置くのは、満たさない行も body を NULL にして残すため。
export function chainRows(
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
  withBodies: boolean,
): Statement {
  const { items, cardLinks } = HISTORY[kind];
  const s = selectionSql(sel);
  const onlyRemoved = withBodies
    ? ""
    : `AND NOT EXISTS (SELECT 1 FROM ${cardLinks} x WHERE x.item_id = c.top AND x.key = l.key)
       AND NOT EXISTS (SELECT 1 FROM chain n JOIN ${cardLinks} y ON y.item_id = n.id AND y.key = l.key
                       WHERE n.top = c.top AND n.depth < c.depth)`;
  return {
    sql: `${chainCte(kind, s)}
       SELECT t.seq AS top, v.seq AS seq, c.depth, l.key, l.card_id, k.body FROM chain c
       ${chainSeqs(items)}
       LEFT JOIN ${cardLinks} l ON l.item_id = c.id
       LEFT JOIN cards k ON k.session_id = l.session_id AND k.card_id = l.card_id ${onlyRemoved}
       ORDER BY t.seq, c.depth, l.idx`,
    params: [sessionId, ...s.params],
  };
}

// m.session_id = ? は、item_comments の主キー (session_id, comment_id) の index を使うために付ける。
export function seenRows(
  kind: HistoryKind,
  sessionId: string,
  sel: Selection,
): Statement {
  const { items, decisions, comments } = HISTORY[kind];
  const s = selectionSql(sel);
  return {
    sql: `${chainCte(kind, s)}
       SELECT t.seq AS top, MAX(v.seq) AS through, MAX(CASE WHEN v.seq < t.seq THEN v.seq END) AS compared FROM chain c
       ${chainSeqs(items)}
       WHERE EXISTS (SELECT 1 FROM ${decisions} d WHERE d.item_id = c.id AND d.actor = 'user')
          OR EXISTS (SELECT 1 FROM ${comments} m WHERE m.session_id = ? AND m.item_id = c.id)
       GROUP BY c.top, t.seq`,
    params: [sessionId, ...s.params, sessionId],
  };
}

export interface SeenRow {
  top: number;
  through: number;
  compared: number | null;
}
interface Seen {
  through: number;
  compared: number | null;
}

export const groupSeen = (rows: readonly SeenRow[]): Map<number, Seen> =>
  new Map(
    rows.map((r) => [r.top, { through: r.through, compared: r.compared }]),
  );

interface ChainCard {
  key: string;
  card_id: number;
  body?: string;
}
export interface ChainVersion {
  seq: number;
  cards: ChainCard[];
}

export function groupChains(
  rows: readonly ChainRow[],
): Map<number, ChainVersion[]> {
  const out = new Map<number, ChainVersion[]>();
  for (const r of rows) {
    const list = out.get(r.top) ?? [];
    out.set(r.top, list);
    // 行は top ごとに depth の順（0 から 1 ずつ）に並ぶので、depth は list の添え字になる。
    let v = list[r.depth];
    if (v === undefined) {
      v = { seq: r.seq, cards: [] };
      list[r.depth] = v;
    }
    if (r.key !== null && r.card_id !== null) {
      v.cards.push({
        key: r.key,
        card_id: r.card_id,
        ...(r.body === null ? {} : { body: r.body }),
      });
    }
  }
  for (const list of out.values()) {
    list.reverse();
  }
  return out;
}

export const cardIdAt = (v: ChainVersion, key: string): number | null =>
  v.cards.find((c) => c.key === key)?.card_id ?? null;

export const contentOf = (c: ChainCard): CardContent | undefined =>
  c.body === undefined ? undefined : cardContent(c.body);

// versions は古い順。
export function screenHistory(
  versions: ChainVersion[],
  seen: Seen | undefined,
): ScreenHistory {
  const now = versions.at(-1);
  if (now === undefined) {
    return {
      chain: [],
      seen_through: null,
      compared_with: null,
      changed_since_seen: [],
      older_cards: [],
      removed_cards: [],
    };
  }
  const earlier = versions.slice(0, -1);
  const compared = earlier.find((v) => v.seq === seen?.compared);
  return {
    chain: versions.map((v) => v.seq),
    seen_through: seen?.through ?? null,
    compared_with: compared?.seq ?? null,
    ...comparedCards(now, earlier, compared),
    removed_cards: removedCardsOf(now, earlier),
  };
}

function comparedCards(
  now: ChainVersion,
  earlier: ChainVersion[],
  compared: ChainVersion | undefined,
): Pick<ScreenHistory, "changed_since_seen" | "older_cards"> {
  if (compared === undefined) {
    return { changed_since_seen: [], older_cards: [] };
  }
  const beforeCompared = earlier.slice(0, earlier.indexOf(compared));
  const inCompared = (c: ChainCard) =>
    compared.cards.some((p) => p.card_id === c.card_id);
  return {
    changed_since_seen: now.cards
      .filter((c) => !inCompared(c))
      .map((c) => c.card_id),
    older_cards: now.cards
      .filter(
        (c) =>
          inCompared(c) &&
          beforeCompared.some((v) => cardIdAt(v, c.key) !== c.card_id),
      )
      .map((c) => c.card_id),
  };
}

// earlier は now より前の版で、古い順。
function removedCardsOf(
  now: ChainVersion,
  earlier: ChainVersion[],
): RemovedCardRef[] {
  const nowKeys = new Set(now.cards.map((c) => c.key));
  const listed = new Set<string>();
  const removedCards: RemovedCardRef[] = [];
  let next = now;
  for (const v of earlier.toReversed()) {
    let anchor: string | null = null;
    for (const c of v.cards) {
      if (nowKeys.has(c.key)) {
        anchor = c.key;
      } else if (!listed.has(c.key)) {
        listed.add(c.key);
        const content = contentOf(c);
        const label = content && cardName(content);
        removedCards.push({
          key: c.key,
          ...(label === undefined ? {} : { label }),
          removed_in: next.seq,
          after: anchor,
        });
      }
    }
    next = v;
  }
  return removedCards;
}

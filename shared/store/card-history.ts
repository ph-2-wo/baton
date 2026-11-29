import { cardLabel } from "../model/card";
import type { CardHistory } from "../model/responses";
import { rowsOf, sessionExists, type Db, type Result } from "./db";
import {
  cardIdAt,
  chainRows,
  contentOf,
  groupChains,
  type ChainRow,
  type ChainVersion,
} from "./chains";
import { HISTORY, itemExists, type HistoryKind } from "./history";
import { oneSelection } from "./selection";

export async function loadCardHistory(
  db: Db,
  sessionId: string,
  kind: HistoryKind,
  seq: number,
): Promise<Result<CardHistory>> {
  if (!(await sessionExists(db, sessionId))) {
    return { ok: false, error: "session_not_found" };
  }
  if (!(await itemExists(db, kind, sessionId, seq))) {
    return { ok: false, error: HISTORY[kind].notFound };
  }
  const sel = oneSelection(kind, sessionId, seq);
  const rows = rowsOf<ChainRow>(
    await db.query(chainRows(kind, sessionId, sel, true)),
  );
  const versions = groupChains(rows).get(seq) ?? [];
  return {
    ok: true,
    value: {
      seqs: versions.map((v) => v.seq),
      cards: historyKeys(versions).map((key) => ({
        key,
        card_ids: versions.map((v) => cardIdAt(v, key)),
      })),
      contents: historyContents(versions),
    },
  };
}

function historyKeys(versions: ChainVersion[]): string[] {
  const keys: string[] = [];
  for (const v of versions.toReversed()) {
    for (const c of v.cards) {
      if (!keys.includes(c.key)) {
        keys.push(c.key);
      }
    }
  }
  return keys;
}

function historyContents(versions: ChainVersion[]): CardHistory["contents"] {
  const contents = new Map<number, CardHistory["contents"][number]>();
  for (const v of versions) {
    for (const c of v.cards) {
      const content = contentOf(c);
      if (contents.has(c.card_id) || content === undefined) {
        continue;
      }
      const label = cardLabel(content);
      contents.set(c.card_id, {
        card_id: c.card_id,
        ...(label === undefined ? {} : { label }),
        content,
      });
    }
  }
  return [...contents.values()];
}

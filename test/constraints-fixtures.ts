import { NOW } from "./helpers";
import { migratedDatabase } from "./sqlite-db";

export const NO_ITEM = 9999;

export function setup() {
  const db = migratedDatabase();
  db.prepare(
    "INSERT INTO sessions (id, workspace, turn, created_at) VALUES ('s', 'o/r', 1, ?)",
  ).run(NOW);
  const run = (sql: string, ...values: (string | number | null)[]) =>
    db.prepare(sql).run(...values);
  const idOf = (seq: number, kind = "action") => {
    const row = db
      .prepare(
        "SELECT id FROM items WHERE session_id = 's' AND item_kind = ? AND seq = ?",
      )
      .get(kind, seq);
    if (row === undefined) {
      throw new Error(`no ${kind} ${String(seq)}`);
    }
    return Number(row.id);
  };
  const insertAction = (
    seq: number,
    {
      question = null as string | null,
      replaces = null as number | null,
      ok = "high",
    } = {},
  ) =>
    run(
      `INSERT INTO items (session_id, item_kind, seq, title, question, ok_forecast, need_forecast, on_ok, on_ng, replaces_id, created_at, created_turn)
       VALUES ('s', 'action', ?, 't', ?, ?, 'mid', 'ok', 'ng', ?, ?, 1)`,
      seq,
      question,
      ok,
      replaces,
      NOW,
    );
  const insertRequest = (
    seq: number,
    {
      question = null,
      replaces = null,
      type = "work",
    }: {
      question?: string | null;
      replaces?: number | null;
      type?: string | null;
    } = {},
  ) =>
    run(
      `INSERT INTO items (session_id, item_kind, seq, title, question, type, replaces_id, created_at, created_turn)
       VALUES ('s', 'request', ?, 't', ?, ?, ?, ?, 1)`,
      seq,
      question,
      type,
      replaces,
      NOW,
    );
  const insertChoice = (
    itemId: number,
    key: string,
    idx: number,
    kind: string,
    reason: string | null,
    itemKind = "action",
  ) =>
    run(
      `INSERT INTO item_choices (session_id, item_kind, item_id, key, idx, label, kind, reason) VALUES ('s', ?, ?, ?, ?, 'l', ?, ?)`,
      itemKind,
      itemId,
      key,
      idx,
      kind,
      reason,
    );
  const insertDecision = (
    itemId: number,
    idx: number,
    actor: string,
    choice: string | null,
    kind: string | null,
    reason: string | null,
    {
      note = null as string | null,
      read = null as number | null,
      itemKind = "action",
    } = {},
  ) =>
    run(
      `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, choice_key, kind, reason, note, decided_at, decided_turn, read_turn)
       VALUES ('s', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      itemKind,
      itemId,
      idx,
      actor,
      choice,
      kind,
      reason,
      note,
      NOW,
      read,
    );
  const insertCard = (
    id: number,
    body = '{"parts":[{"part":"text","body":"b"}]}',
  ) =>
    run(
      "INSERT INTO cards (session_id, card_id, body) VALUES ('s', ?, ?)",
      id,
      body,
    );
  const insertItemCard = (
    itemId: number,
    idx: number,
    key: string,
    cardId: number,
    itemKind = "action",
  ) =>
    run(
      "INSERT INTO item_cards (session_id, item_kind, item_id, idx, key, card_id) VALUES ('s', ?, ?, ?, ?, ?)",
      itemKind,
      itemId,
      idx,
      key,
      cardId,
    );
  return {
    db,
    run,
    idOf,
    insertAction,
    insertRequest,
    insertChoice,
    insertDecision,
    insertCard,
    insertItemCard,
  };
}

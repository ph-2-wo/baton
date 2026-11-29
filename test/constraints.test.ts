import { describe, expect, it } from "vitest";
import {
  PRIMARY_KEYS,
  isPkConflict,
  isReplacedConflict,
  isSeqConflict,
} from "../shared/store/db";
import { toDbError } from "../shared/store/sqlite-errors";
import { NOW } from "./helpers";
import { NO_ITEM, setup } from "./constraints-fixtures";

describe("table constraints", () => {
  it("enforces the action CHECKs and foreign keys", () => {
    const { insertAction } = setup();
    insertAction(1);
    expect(() => insertAction(2, { ok: "medium" })).toThrow(/CHECK/u);
    expect(() => insertAction(2, { question: "" })).toThrow(/CHECK/u);
    expect(() => insertAction(0)).toThrow(/CHECK/u);
    expect(() => insertAction(1)).toThrow(/items_seq_taken/u);
    expect(() => insertAction(2, { replaces: NO_ITEM })).toThrow(
      /FOREIGN KEY/u,
    );
  });

  it("keeps the columns of the other kind empty: an action has the forecasts and on_ok・on_ng and no type, a request the other way round", () => {
    const { run, insertAction, insertRequest } = setup();
    const item = (
      kind: string,
      seq: number,
      {
        forecast = null as string | null,
        onOk = null as string | null,
        type = null as string | null,
      } = {},
    ) =>
      run(
        `INSERT INTO items (session_id, item_kind, seq, title, ok_forecast, need_forecast, on_ok, on_ng, type, created_at, created_turn)
         VALUES ('s', ?, ?, 't', ?, ?, ?, ?, ?, ?, 1)`,
        kind,
        seq,
        forecast,
        forecast,
        onOk,
        onOk,
        type,
        NOW,
      );
    insertAction(1);
    insertRequest(2);
    insertRequest(3, { type: "report" });
    expect(() => item("action", 4, { onOk: "ok" })).toThrow(/CHECK/u);
    expect(() => item("action", 4, { forecast: "high" })).toThrow(/CHECK/u);
    expect(() =>
      item("action", 4, { forecast: "high", onOk: "ok", type: "work" }),
    ).toThrow(/CHECK/u);
    expect(() => insertRequest(4, { type: null })).toThrow(/CHECK/u);
    expect(() => insertRequest(4, { type: "memo" })).toThrow(/CHECK/u);
    expect(() =>
      item("request", 4, { forecast: "high", type: "work" }),
    ).toThrow(/CHECK/u);
    expect(() => item("request", 4, { onOk: "ok", type: "work" })).toThrow(
      /CHECK/u,
    );
    expect(() => item("memo", 4, { type: "work" })).toThrow(/CHECK/u);
  });

  it("numbers actions and requests in one sequence, and lets one replace only one of the same kind", () => {
    const { idOf, insertAction, insertRequest } = setup();
    insertAction(1);
    expect(() => insertRequest(1)).toThrow(/items_seq_taken/u);
    insertRequest(2);
    insertRequest(3, { replaces: idOf(2, "request") });
    insertAction(4, { replaces: idOf(1) });
    insertAction(5);
    expect(() => insertRequest(6, { replaces: idOf(5) })).toThrow(
      /FOREIGN KEY/u,
    );
    expect(() => insertRequest(6, { replaces: idOf(2, "request") })).toThrow(
      /UNIQUE/u,
    );
  });

  it("lists in PRIMARY_KEYS the same primary key columns as the migrated tables", () => {
    const { db } = setup();
    for (const [table, columns] of Object.entries(PRIMARY_KEYS)) {
      const pk = (
        db.prepare(`PRAGMA table_info(${table})`).all() as {
          name: string;
          pk: number;
        }[]
      )
        .filter((c) => c.pk > 0)
        .toSorted((a, b) => a.pk - b.pk)
        .map((c) => c.name);
      expect([table, pk]).toEqual([table, [...columns]]);
    }
  });

  // toDbError を通して見分けるのは、Db の実装と同じ見分け方を確かめるため。
  it("tells a seq conflict apart from a replaces_id conflict and a primary-key conflict by the real error message", () => {
    const { idOf, insertAction, insertRequest, insertCard } = setup();
    const error = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return toDbError(e);
      }
      throw new Error("did not throw");
    };
    insertAction(1);
    insertAction(2, { replaces: idOf(1) });
    insertRequest(3);
    insertRequest(4, { replaces: idOf(3, "request") });
    insertCard(1);
    const seq = error(() => insertAction(1));
    const replaced = error(() => insertAction(5, { replaces: idOf(1) }));
    const requestSeq = error(() => insertRequest(1));
    const requestReplaced = error(() =>
      insertRequest(5, { replaces: idOf(3, "request") }),
    );
    const card = error(() => insertCard(1));
    expect([isSeqConflict(seq), isReplacedConflict(seq)]).toEqual([
      true,
      false,
    ]);
    expect([isSeqConflict(replaced), isReplacedConflict(replaced)]).toEqual([
      false,
      true,
    ]);
    expect([
      isSeqConflict(requestSeq),
      isReplacedConflict(requestReplaced),
    ]).toEqual([true, true]);
    expect([isPkConflict(card, "cards"), isSeqConflict(card)]).toEqual([
      true,
      false,
    ]);
  });

  it("keeps cards as valid JSON and an action's card keys and card ids unique", () => {
    const { idOf, insertAction, insertCard, insertItemCard } = setup();
    insertAction(1);
    const a1 = idOf(1);
    insertCard(1);
    insertCard(2, '{"parts":[{"part":"diff","file":"f","diff":"+x"}]}');
    expect(() => insertCard(3, "not json")).toThrow(/CHECK/u);
    expect(() => insertCard(1, "{}")).toThrow(/UNIQUE/u);
    insertItemCard(a1, 0, "why", 1);
    expect(() => insertItemCard(a1, 1, "why", 2)).toThrow(/UNIQUE/u);
    expect(() => insertItemCard(a1, 1, "other", 1)).toThrow(/UNIQUE/u);
    expect(() => insertItemCard(a1, 1, "x", 9)).toThrow(/FOREIGN KEY/u);
    expect(() => insertItemCard(NO_ITEM, 0, "x", 2)).toThrow(/FOREIGN KEY/u);
    expect(() => insertItemCard(a1, 1, "x", 2, "request")).toThrow(
      /FOREIGN KEY/u,
    );
  });

  it("requires a reason exactly for withdrawn choices, and the kinds of the item's kind", () => {
    const { idOf, insertAction, insertRequest, insertChoice } = setup();
    insertAction(1);
    const a1 = idOf(1);
    insertChoice(a1, "ok", 0, "approved", null);
    insertChoice(a1, "fix", 1, "withdrawn", "sent_back");
    expect(() => insertChoice(a1, "a", 2, "withdrawn", null)).toThrow(/CHECK/u);
    expect(() => insertChoice(a1, "b", 2, "approved", "rejected")).toThrow(
      /CHECK/u,
    );
    expect(() => insertChoice(a1, "c", 2, "deferred", null)).toThrow(/CHECK/u);
    expect(() => insertChoice(a1, "e", 2, "completed", null)).toThrow(/CHECK/u);
    expect(() => insertChoice(a1, "ok", 2, "approved", null)).toThrow(
      /UNIQUE/u,
    );
    expect(() => insertChoice(a1, "d", 0, "approved", null)).toThrow(/UNIQUE/u);
    insertRequest(2);
    const r1 = idOf(2, "request");
    insertChoice(r1, "done", 0, "completed", null, "request");
    insertChoice(r1, "fix", 1, "withdrawn", "sent_back", "request");
    expect(() =>
      insertChoice(r1, "ok", 2, "approved", null, "request"),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertChoice(NO_ITEM, "ok", 0, "completed", null, "request"),
    ).toThrow(/FOREIGN KEY/u);
    expect(() =>
      insertChoice(a1, "done", 2, "completed", null, "request"),
    ).toThrow(/FOREIGN KEY/u);
  });

  it("enforces the decision CHECKs for user and agent rows", () => {
    const { idOf, insertAction, insertChoice, insertDecision } = setup();
    insertAction(1);
    const a1 = idOf(1);
    insertChoice(a1, "ok", 0, "approved", null);
    insertDecision(a1, 0, "user", "ok", "approved", null);
    insertDecision(a1, 1, "user", null, null, null);
    expect(() => insertDecision(a1, 2, "user", "ok", null, null)).toThrow(
      /CHECK/u,
    );
    expect(() => insertDecision(a1, 2, "user", null, "approved", null)).toThrow(
      /CHECK/u,
    );
    expect(() =>
      insertDecision(a1, 2, "user", "nope", "approved", null),
    ).toThrow(/FOREIGN KEY/u);
    expect(() =>
      insertDecision(a1, 2, "agent", null, "approved", null),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 2, "agent", "ok", "approved", null, { read: 1 }),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 2, "agent", null, "withdrawn", null, { read: 1 }),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 2, "agent", null, "partially_approved", null, {
        read: 1,
      }),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 2, "agent", null, "completed", null, { read: 1 }),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 2, "robot", null, "approved", null, { read: 1 }),
    ).toThrow(/CHECK/u);
    expect(() =>
      insertDecision(a1, 1, "agent", null, "approved", null, { read: 1 }),
    ).toThrow(/UNIQUE/u);
    insertDecision(a1, 2, "agent", null, "deferred", null, { read: 1 });
  });

  it("lists as pending the actions without a row or whose newest row unsets the choice", () => {
    const { db, idOf, insertAction, insertChoice, insertDecision } = setup();
    for (const seq of [1, 2, 3, 4]) {
      insertAction(seq);
      insertChoice(idOf(seq), "ok", 0, "approved", null);
    }
    insertDecision(idOf(2), 0, "user", "ok", "approved", null);
    insertDecision(idOf(3), 0, "user", "ok", "approved", null);
    insertDecision(idOf(3), 1, "user", null, null, null);
    insertDecision(idOf(4), 0, "agent", null, "approved", null, { read: 1 });
    expect(
      db
        .prepare(
          "SELECT seq FROM pending_items WHERE item_kind = 'action' ORDER BY seq",
        )
        .all(),
    ).toEqual([{ seq: 1 }, { seq: 3 }]);
    expect(
      db
        .prepare(
          "SELECT i.seq, d.idx FROM current_item_decisions d JOIN items i ON i.id = d.item_id WHERE d.item_kind = 'action' ORDER BY i.seq",
        )
        .all(),
    ).toEqual([
      { seq: 2, idx: 0 },
      { seq: 3, idx: 1 },
      { seq: 4, idx: 0 },
    ]);
  });

  it("keeps comments pointing at a card of that action, or at the action when card_id is null", () => {
    const { run, idOf, insertAction, insertCard, insertItemCard } = setup();
    insertAction(1);
    insertAction(2);
    insertCard(1);
    insertItemCard(idOf(1), 0, "why", 1);
    const comment = (
      id: number,
      seq: number,
      card: number | null,
      text = "c",
    ) =>
      run(
        "INSERT INTO item_comments (session_id, comment_id, item_kind, item_id, card_id, text, created_at) VALUES ('s', ?, 'action', ?, ?, ?, ?)",
        id,
        idOf(seq),
        card,
        text,
        NOW,
      );
    comment(1, 1, 1);
    comment(2, 1, null);
    expect(() => comment(3, 2, 1)).toThrow(/FOREIGN KEY/u);
    expect(() => comment(3, 1, null, "")).toThrow(/CHECK/u);
    expect(() => comment(1, 1, null)).toThrow(/UNIQUE/u);
  });

  it("keeps a comment pointing at an action or a request of its kind, and a card only of the one it points at", () => {
    const {
      run,
      idOf,
      insertAction,
      insertRequest,
      insertCard,
      insertItemCard,
    } = setup();
    insertAction(1);
    insertCard(1);
    insertCard(2);
    const a1 = idOf(1);
    insertItemCard(a1, 0, "why", 1);
    insertRequest(2);
    const r1 = idOf(2, "request");
    insertItemCard(r1, 0, "how", 2, "request");
    const comment = (
      id: number,
      kind: string | null,
      itemId: number | null,
      card: number | null = null,
    ) =>
      run(
        "INSERT INTO item_comments (session_id, comment_id, item_kind, item_id, card_id, text, created_at) VALUES ('s', ?, ?, ?, ?, 'c', ?)",
        id,
        kind,
        itemId,
        card,
        NOW,
      );
    comment(1, "request", r1);
    comment(2, "request", r1, 2);
    comment(3, "action", a1, 1);
    expect(() => comment(4, null, r1)).toThrow(/NOT NULL/u);
    expect(() => comment(4, "request", null)).toThrow(/NOT NULL/u);
    expect(() => comment(4, "request", r1, 1)).toThrow(/FOREIGN KEY/u);
    expect(() => comment(4, "action", a1, 2)).toThrow(/FOREIGN KEY/u);
    expect(() => comment(4, "request", NO_ITEM)).toThrow(/FOREIGN KEY/u);
    expect(() => comment(4, "action", r1)).toThrow(/FOREIGN KEY/u);
  });

  it("keeps a request's card keys and card ids unique, like an action's", () => {
    const { idOf, insertRequest, insertCard, insertItemCard } = setup();
    insertRequest(1);
    insertCard(1);
    insertCard(2);
    const r1 = idOf(1, "request");
    const link = (itemId: number, idx: number, key: string, cardId: number) =>
      insertItemCard(itemId, idx, key, cardId, "request");
    link(r1, 0, "how", 1);
    expect(() => link(r1, 1, "how", 2)).toThrow(/UNIQUE/u);
    expect(() => link(r1, 1, "other", 1)).toThrow(/UNIQUE/u);
    expect(() => link(r1, 0, "other", 2)).toThrow(/UNIQUE/u);
    expect(() => link(r1, 1, "x", 9)).toThrow(/FOREIGN KEY/u);
    expect(() => link(NO_ITEM, 0, "x", 2)).toThrow(/FOREIGN KEY/u);
  });

  it("enforces the request and request decision CHECKs and lists undecided requests as pending", () => {
    const { db, idOf, insertRequest, insertChoice, insertDecision } = setup();
    for (const seq of [1, 2, 3]) {
      insertRequest(seq);
    }
    expect(() => insertRequest(4, { question: "" })).toThrow(/CHECK/u);
    expect(() => insertRequest(4, { replaces: NO_ITEM })).toThrow(
      /FOREIGN KEY/u,
    );
    const decide = (
      seq: number,
      idx: number,
      actor: string,
      kind: string | null,
      reason: string | null,
      read: number | null,
      choice: string | null = null,
    ) =>
      insertDecision(idOf(seq, "request"), idx, actor, choice, kind, reason, {
        read,
        itemKind: "request",
      });
    expect(() => decide(1, 0, "user", "withdrawn", "unneeded", null)).toThrow(
      /CHECK/u,
    );
    expect(() => decide(1, 0, "agent", null, null, 1)).toThrow(/CHECK/u);
    expect(() => decide(1, 0, "agent", "completed", null, null)).toThrow(
      /CHECK/u,
    );
    expect(() => decide(1, 0, "agent", "withdrawn", null, 1)).toThrow(/CHECK/u);
    expect(() => decide(1, 0, "agent", "approved", null, 1)).toThrow(/CHECK/u);
    expect(() => decide(1, 0, "user", "deferred", null, null)).toThrow(
      /CHECK/u,
    );
    insertChoice(
      idOf(3, "request"),
      "fix",
      0,
      "withdrawn",
      "sent_back",
      "request",
    );
    expect(() =>
      decide(3, 0, "agent", "withdrawn", "sent_back", 1, "fix"),
    ).toThrow(/CHECK/u);
    expect(() =>
      decide(1, 0, "user", "withdrawn", "sent_back", null, "fix"),
    ).toThrow(/FOREIGN KEY/u);
    decide(1, 0, "user", "completed", null, null);
    decide(2, 0, "user", "completed", null, null);
    decide(2, 1, "user", null, null, null);
    decide(3, 0, "user", "withdrawn", "sent_back", null, "fix");
    expect(
      db
        .prepare(
          "SELECT seq FROM pending_items WHERE item_kind = 'request' ORDER BY seq",
        )
        .all(),
    ).toEqual([{ seq: 2 }]);
  });

  it("enforces the deferral CHECKs and lists only undecided deferrals as pending", () => {
    const { db, run, idOf, insertAction, insertRequest } = setup();
    insertAction(1);
    insertRequest(2);
    const a1 = idOf(1);
    const r2 = idOf(2, "request");
    const deferral = (seq: number, from: number | null = null, revisit = "w") =>
      run(
        `INSERT INTO deferrals (session_id, seq, title, revisit_when, from_item_id, created_at, created_turn) VALUES ('s', ?, 't', ?, ?, ?, 1)`,
        seq,
        revisit,
        from,
        NOW,
      );
    for (const seq of [1, 2, 3]) {
      deferral(seq);
    }
    deferral(4, a1);
    expect(() => deferral(5, null, "")).toThrow(/CHECK/u);
    expect(() => deferral(5, NO_ITEM)).toThrow(/FOREIGN KEY/u);
    expect(() => deferral(5, r2)).toThrow(/FOREIGN KEY/u);
    expect(() =>
      run(
        `INSERT INTO deferrals (session_id, seq, title, revisit_when, from_item_id, from_item_kind, created_at, created_turn) VALUES ('s', 5, 't', 'w', ?, 'request', ?, 1)`,
        r2,
        NOW,
      ),
    ).toThrow(/CHECK/u);
    const decide = (
      seq: number,
      kind: string,
      reason: string | null,
      resumed: number | null,
    ) =>
      run(
        `INSERT INTO deferral_decisions (session_id, seq, kind, reason, resumed_item_id, note, decided_at, decided_turn) VALUES ('s', ?, ?, ?, ?, NULL, ?, 1)`,
        seq,
        kind,
        reason,
        resumed,
        NOW,
      );
    expect(() => decide(1, "withdrawn", null, null)).toThrow(/CHECK/u);
    expect(() => decide(1, "resumed", null, null)).toThrow(/CHECK/u);
    expect(() => decide(1, "resumed", null, NO_ITEM)).toThrow(/FOREIGN KEY/u);
    expect(() => decide(1, "resumed", null, r2)).toThrow(/FOREIGN KEY/u);
    expect(() => decide(9, "withdrawn", "unneeded", null)).toThrow(
      /FOREIGN KEY/u,
    );
    decide(1, "resumed", null, a1);
    decide(2, "withdrawn", "unneeded", null);
    decide(4, "withdrawn", "unneeded", null);
    expect(() => decide(1, "withdrawn", "unneeded", null)).toThrow(/UNIQUE/u);
    expect(db.prepare("SELECT seq FROM pending_deferrals").all()).toEqual([
      { seq: 3 },
    ]);
  });

  it("allows a pending key only once and only for an existing action or request", () => {
    const { run, idOf, insertAction } = setup();
    insertAction(1);
    const key = (kind: string, itemId: number) =>
      run(
        "INSERT INTO pending_item_keys (session_id, item_kind, item_id) VALUES ('s', ?, ?)",
        kind,
        itemId,
      );
    key("action", idOf(1));
    expect(() => key("action", idOf(1))).toThrow(/UNIQUE/u);
    expect(() => key("action", NO_ITEM)).toThrow(/FOREIGN KEY/u);
    expect(() => key("request", idOf(1))).toThrow(/FOREIGN KEY/u);
  });
});

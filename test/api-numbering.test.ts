import { describe, expect, it } from "vitest";
import { TRIGGERS } from "../shared/store/schema-triggers";
import { racingCalls } from "./api-fixtures";
import { NOW, S, action, setup, text } from "./helpers";
import { migratedDatabase } from "./sqlite-db";

// seq を種類ごとに振っていた頃の行は、trigger の items_seq_taken が RAISE(ABORT) で拒む。
function legacySession() {
  const db = migratedDatabase();
  db.exec("DROP TRIGGER items_seq_taken");
  db.exec(`
INSERT INTO sessions (id, workspace, turn, created_at, last_turn_at) VALUES ('${S}', 'o/r', 1, '${NOW}', '${NOW}');
INSERT INTO items (session_id, item_kind, seq, title, ok_forecast, need_forecast, on_ok, on_ng, replaces_id, created_at, created_turn)
VALUES ('${S}', 'action', 1, 'A1', 'high', 'low', 'ok', 'ng', NULL, '${NOW}', 1);
INSERT INTO items (session_id, item_kind, seq, title, type, created_at, created_turn)
VALUES ('${S}', 'request', 1, 'R1', 'report', '${NOW}', 1);
INSERT INTO items (session_id, item_kind, seq, title, ok_forecast, need_forecast, on_ok, on_ng, replaces_id, created_at, created_turn)
VALUES ('${S}', 'action', 2, 'A2', 'high', 'low', 'ok', 'ng', 1, '${NOW}', 1);
INSERT INTO items (session_id, item_kind, seq, title, type, created_at, created_turn)
VALUES ('${S}', 'request', 2, 'R2', 'work', '${NOW}', 1);
`);
  for (const s of TRIGGERS) {
    db.exec(s);
  }
  return setup(db);
}

describe("one sequence of numbers", () => {
  it("numbers actions and user requests in one sequence, a replacement included, and keeps another session's numbers apart", async () => {
    const t = setup();
    await t.turn();
    expect((await t.register("a")).body).toMatchObject({ seq: 1 });
    expect((await t.registerRequest("r")).body).toMatchObject({ seq: 2 });
    expect(
      (await t.register("a2", { replaces: { seq: 1, reason: "sent_back" } }))
        .body,
    ).toMatchObject({ seq: 3 });
    expect(await t.detail(3)).toMatchObject({ seq: 3, replaces_seq: 1 });
    expect(await t.detail(1)).toMatchObject({ replaced_by: 3 });
    await t.agent.turn({ workspace: "o/r" }, "other");
    expect(
      (await t.agent.registerRequest({ title: "q" }, "other")).body,
    ).toMatchObject({ seq: 1 });
    expect((await t.turn()).body).toMatchObject({
      pending_seqs: [3],
      pending_request_seqs: [2],
    });
  });

  it("continues a session numbered per kind from the largest number of either kind", async () => {
    const t = legacySession();
    expect((await t.registerRequest("r")).body).toMatchObject({ seq: 3 });
    expect((await t.register("a")).body).toMatchObject({ seq: 4 });
  });

  it("retries once when a user request registered at the same time took the number", async () => {
    const { agent, cutInOnce } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    cutInOnce(
      `INSERT INTO items (session_id, item_kind, seq, title, type, created_at, created_turn)
       VALUES ('${S}', 'request', 1, 'other', 'work', '${NOW}', 1);
       INSERT INTO cards (session_id, card_id, body) VALUES ('${S}', 1, '{"parts":[{"part":"text","body":"x"}]}')`,
    );
    expect(await agent.register(action("a"))).toEqual({
      ok: true,
      body: { seq: 2, cards: [{ key: "why", card_id: 2, changed: true }] },
    });
  });
});

describe("get one item by its number", () => {
  it("returns the one item with its kind and the same body as the read of that kind", async () => {
    const t = setup();
    await t.turn();
    await t.register("a", { cards: [text("why", "理由")] });
    await t.registerRequest("r", { type: "report" });
    await t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
      text: "R へ",
    });
    expect(await t.agent.items(1)).toEqual({
      ok: true,
      body: { items: [{ item_kind: "action", ...(await t.detail(1)) }] },
    });
    expect(await t.agent.items(2)).toEqual({
      ok: true,
      body: {
        items: [{ item_kind: "request", ...(await t.requestDetail(2)) }],
      },
    });
    expect(await t.agent.items(2)).toMatchObject({
      body: {
        items: [{ seq: 2, type: "report", comments: [{ text: "R へ" }] }],
      },
    });
  });

  it("returns both the action and the user request, in the order they were registered, when a session numbered per kind gave them the same number", async () => {
    const t = legacySession();
    expect(await t.agent.items(2)).toEqual({
      ok: true,
      body: {
        items: [
          { item_kind: "action", ...(await t.detail(2)) },
          { item_kind: "request", ...(await t.requestDetail(2)) },
        ],
      },
    });
    expect(await t.agent.items(1)).toMatchObject({
      body: {
        items: [
          { item_kind: "action", title: "A1", replaced_by: 2 },
          { item_kind: "request", title: "R1", type: "report" },
        ],
      },
    });
  });

  it("refuses a number no item has, and an unknown session", async () => {
    const t = setup();
    await t.turn();
    await t.register("a");
    expect(await t.agent.items(2)).toMatchObject({
      status: 404,
      body: { error: "item_not_found" },
    });
    expect(await t.agent.items(1, "none")).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
  });
});

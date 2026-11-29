import { describe, expect, it } from "vitest";
import { NOW, S, action, itemId, setup, text } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

describe("replace", () => {
  const cards = [
    text("why", "理由"),
    text("how", "やり方"),
    text("risk", "懸念"),
  ];
  const replaces = { seq: 1, reason: "sent_back" };

  async function seeded() {
    const t = setup();
    await t.turn();
    await t.register("a", {
      cards,
      question: "これでよいか",
      choices: [
        { key: "go", label: "進める", kind: "approved" },
        { key: "back", label: "戻す", kind: "withdrawn", reason: "sent_back" },
      ],
    });
    return t;
  }
  const keys = (body: Record<string, unknown>) =>
    (body.cards as { key: string; card_id: number; changed: boolean }[]).map(
      (c) => [c.key, c.card_id, c.changed],
    );

  it("withdraws a pending original as the agent and swaps only the sent card's content in place", async () => {
    const { register, detail } = await seeded();
    const r = await register("a2", {
      cards: [text("how", "直したやり方")],
      replaces,
    });
    expect(r.ok).toBe(true);
    expect(keys(r.body)).toEqual([
      ["why", 1, false],
      ["how", 4, true],
      ["risk", 3, false],
    ]);
    expect(r.body).toMatchObject({ seq: 2, sent_back_in_a_row: 1 });
    expect((await detail(1)).decisions).toMatchObject([
      { actor: "agent", kind: "withdrawn", reason: "sent_back" },
    ]);
    expect(await detail(2)).toMatchObject({
      question: "これでよいか",
      choices: [{ key: "go" }, { key: "back" }],
    });
  });

  it("keeps the card when the same content is sent again", async () => {
    const { register } = await seeded();
    expect(
      keys(
        (await register("a2", { cards: [text("why", "理由")], replaces })).body,
      ),
    ).toEqual([
      ["why", 1, false],
      ["how", 2, false],
      ["risk", 3, false],
    ]);
  });

  it("reorders, removes and adds cards with order", async () => {
    const { register } = await seeded();
    const r = await register("a2", {
      cards: [text("new", "足したもの")],
      order: ["risk", "new", "why"],
      replaces,
    });
    expect(keys(r.body)).toEqual([
      ["risk", 3, false],
      ["new", 4, true],
      ["why", 1, false],
    ]);
  });

  it("rejects a new key without order or outside order, an unknown key in order, and a sent card left out of order", async () => {
    const { register, raw } = await seeded();
    expect(
      await register("a2", { cards: [text("new", "x")], replaces }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    expect(
      await register("a2", {
        cards: [text("new", "x")],
        order: ["why"],
        replaces,
      }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    expect(
      await register("a2", { cards: [], order: ["why", "nope"], replaces }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    expect(
      await register("a2", {
        cards: [text("how", "x")],
        order: ["why"],
        replaces,
      }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 1,
    });
    expect(
      raw
        .prepare(
          "SELECT COUNT(*) AS n FROM item_decisions WHERE item_kind = 'action'",
        )
        .get(),
    ).toEqual({
      n: 0,
    });
  });

  it("leaves the screen's withdrawal as the decision instead of adding the agent's", async () => {
    const { register, choose, detail } = await seeded();
    await choose(1, "back");
    expect(
      await register("a2", {
        cards: [],
        replaces: { seq: 1, reason: "rejected" },
      }),
    ).toMatchObject({ ok: true, body: { sent_back_in_a_row: 1 } });
    expect((await detail(1)).decisions).toMatchObject([
      {
        actor: "user",
        choice_key: "back",
        kind: "withdrawn",
        reason: "sent_back",
      },
    ]);
  });

  it("returns replaces_not_pending for an original approved on the screen, decided by the agent, already replaced or missing", async () => {
    const { register, choose, agent, raw } = await seeded();
    await choose(1, "go");
    expect(await register("x", { replaces })).toMatchObject({
      status: 409,
      body: { error: "replaces_not_pending" },
    });
    await register("b");
    await agent.approve(2, {});
    expect(
      await register("x", { replaces: { seq: 2, reason: "sent_back" } }),
    ).toMatchObject({ status: 409 });
    await register("c");
    await register("c2", { replaces: { seq: 3, reason: "sent_back" } });
    expect(
      await register("x", { replaces: { seq: 3, reason: "sent_back" } }),
    ).toMatchObject({ status: 409 });
    expect(
      await register("x", { replaces: { seq: 9, reason: "sent_back" } }),
    ).toMatchObject({ status: 409 });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 4,
    });
  });

  it("refuses screen presses and agent decisions on a replaced action", async () => {
    const { register, choose, agent } = await seeded();
    await choose(1, "back");
    await register("a2", { replaces });
    expect(await choose(1, "go")).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(await agent.approve(1, {})).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
  });

  it("rolls back the new action when the original gets decided by the agent in between", async () => {
    const raw = migratedDatabase();
    const db = sqliteDb(raw);
    let armed = false;
    const racing = {
      ...db,
      async transaction(statements: Parameters<typeof db.transaction>[0]) {
        if (armed) {
          armed = false;
          raw.exec(
            `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, kind, decided_at, decided_turn, read_turn) VALUES ('${S}', 'action', ${itemId("action", 1)}, 0, 'agent', 'approved', '${NOW}', 1, 1)`,
          );
        }
        return db.transaction(statements);
      },
    };
    // raw.exec で実行する SQL は pending_item_keys を作り直さないので、setup の checkSync に false を渡す。
    const { agent } = setup(raw, () => racing, false);
    await agent.turn({ workspace: "o/r" });
    await agent.register(action("a"));
    armed = true;
    expect(await agent.register(action("a2", { replaces }))).toMatchObject({
      status: 409,
      body: { error: "replaces_not_pending" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 1,
    });
  });

  it("refuses the second of two re-issues of the same action racing after a withdrawn choice was pressed", async () => {
    const raw = migratedDatabase();
    const db = sqliteDb(raw);
    let armed = false;
    const racing = {
      ...db,
      async transaction(statements: Parameters<typeof db.transaction>[0]) {
        if (armed) {
          armed = false;
          raw.exec(
            `INSERT INTO items (session_id, item_kind, seq, title, question, ok_forecast, need_forecast, on_ok, on_ng, replaces_id, created_at, created_turn) VALUES ('${S}', 'action', 2, 'other', NULL, 'high', 'high', 'x', 'y', ${itemId("action", 1)}, '${NOW}', 1)`,
          );
        }
        return db.transaction(statements);
      },
    };
    // raw.exec で実行する SQL は pending_item_keys を作り直さないので、setup の checkSync に false を渡す。
    const { agent } = setup(raw, () => racing, false);
    await agent.turn({ workspace: "o/r" });
    await agent.register(
      action("a", {
        choices: [
          { key: "go", label: "進める", kind: "approved" },
          {
            key: "back",
            label: "戻す",
            kind: "withdrawn",
            reason: "sent_back",
          },
        ],
      }),
    );
    raw.exec(
      `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, choice_key, kind, reason, decided_at, decided_turn) VALUES ('${S}', 'action', ${itemId("action", 1)}, 0, 'user', 'back', 'withdrawn', 'sent_back', '${NOW}', 1)`,
    );
    armed = true;
    expect(await agent.register(action("a2", { replaces }))).toMatchObject({
      status: 409,
      body: { error: "replaces_not_pending" },
    });
    expect(
      raw
        .prepare(
          `SELECT COUNT(*) AS n FROM items WHERE replaces_id = ${itemId("action", 1)}`,
        )
        .get(),
    ).toEqual({ n: 1 });
  });
});

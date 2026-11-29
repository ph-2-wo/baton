import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { PENDING_LIMITS } from "../shared/model/limits";
import { NOW, S, action, setup, text } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

describe("register and list", () => {
  it("issues seq from 1, returns the cards and lists pending ones with the choices that were sent", async () => {
    const { turn, register, agent } = setup();
    await turn();
    expect(await register("a", { question: "これでよいか" })).toEqual({
      ok: true,
      body: { seq: 1, cards: [{ key: "why", card_id: 1, changed: true }] },
    });
    await turn();
    await register("b", {
      cards: [
        text("why", "理由", "なぜ"),
        { key: "api", part: "diff", file: "POST /items", diff: "+tags" },
      ],
      choices: [
        { key: "go", label: "進める", kind: "approved", recommended: true },
        { key: "stop", label: "やめる", kind: "withdrawn", reason: "unneeded" },
      ],
    });
    await agent.turn({ workspace: "o/r" }, "other");
    expect((await agent.register(action("c"), "other")).body).toMatchObject({
      seq: 1,
      cards: [{ card_id: 1 }],
    });

    expect((await agent.pending()).body).toEqual({
      actions: [
        {
          seq: 1,
          title: "a",
          question: "これでよいか",
          ok_forecast: "high",
          need_forecast: "mid",
          on_ok: "進める",
          on_ng: "止まる",
          replaces_seq: null,
          created_at: NOW,
          created_turn: 1,
          choices: [
            {
              key: "ok",
              label: "ok",
              kind: "approved",
              reason: null,
              recommended: false,
            },
            {
              key: "fix",
              label: "直してほしい",
              kind: "withdrawn",
              reason: "sent_back",
              recommended: false,
            },
            {
              key: "no",
              label: "やらない",
              kind: "withdrawn",
              reason: "rejected",
              recommended: false,
            },
          ],
          cards: [{ key: "why", card_id: 1, parts: ["text"], changed: true }],
        },
        {
          seq: 2,
          title: "b",
          question: null,
          ok_forecast: "high",
          need_forecast: "mid",
          on_ok: "進める",
          on_ng: "止まる",
          replaces_seq: null,
          created_at: NOW,
          created_turn: 2,
          choices: [
            {
              key: "go",
              label: "進める",
              kind: "approved",
              reason: null,
              recommended: true,
            },
            {
              key: "stop",
              label: "やめる",
              kind: "withdrawn",
              reason: "unneeded",
              recommended: false,
            },
          ],
          cards: [
            {
              key: "why",
              card_id: 2,
              parts: ["text"],
              label: "なぜ",
              changed: true,
            },
            {
              key: "api",
              card_id: 3,
              parts: ["diff"],
              label: "POST /items",
              changed: true,
            },
          ],
        },
      ],
      requests: [],
      deferrals: [],
    });
  });

  it("returns the card contents only when bodies are asked for", async () => {
    const { turn, register, agent } = setup();
    await turn();
    await register("a", {
      cards: [
        text("why", "理由", "なぜ"),
        { key: "flow", part: "mermaid", body: "flowchart LR\n A --> B" },
      ],
    });
    const actions = (await agent.pending({ bodies: true })).body.actions as {
      cards: unknown[];
    }[];
    expect(itemAt(actions, 0).cards).toEqual([
      {
        key: "why",
        card_id: 1,
        parts: ["text"],
        label: "なぜ",
        changed: true,
        content: { title: "なぜ", parts: [{ part: "text", body: "理由" }] },
      },
      {
        key: "flow",
        card_id: 2,
        parts: ["mermaid"],
        changed: true,
        content: {
          parts: [{ part: "mermaid", body: "flowchart LR\n A --> B" }],
        },
      },
    ]);
  });

  it("rejects an invalid body with invalid_value and the column name and records nothing", async () => {
    const { turn, register, raw } = setup();
    await turn();
    expect(await register("1行目\n2行目")).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "title" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 0,
    });
  });

  it("refuses a new action without choices, naming choices, and records nothing", async () => {
    const { turn, agent, raw } = setup();
    await turn();
    const { choices: _choices, ...noChoices } = action("a");
    expect(await agent.register(noChoices)).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "choices" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({ n: 0 });
  });

  it("retries once when another registration took the same seq", async () => {
    const raw = migratedDatabase();
    const db = sqliteDb(raw);
    let armed = false;
    const racing = {
      ...db,
      async transaction(statements: Parameters<typeof db.transaction>[0]) {
        if (armed) {
          armed = false;
          raw.exec(
            `INSERT INTO items (session_id, item_kind, seq, title, ok_forecast, need_forecast, on_ok, on_ng, created_at, created_turn)
             VALUES ('${S}', 'action', 1, 'other', 'high', 'mid', 'o', 'n', '${NOW}', 1);
             INSERT INTO cards (session_id, card_id, body) VALUES ('${S}', 1, '{"parts":[{"part":"text","body":"x"}]}')`,
          );
        }
        return db.transaction(statements);
      },
    };
    // raw.exec で実行する SQL は pending_item_keys を作り直さないので、setup の checkSync に false を渡す。
    const { agent } = setup(raw, () => racing, false);
    await agent.turn({ workspace: "o/r" });
    armed = true;
    expect(await agent.register(action("a"))).toEqual({
      ok: true,
      body: { seq: 2, cards: [{ key: "why", card_id: 2, changed: true }] },
    });
  });
});

describe("get one action", () => {
  it("returns the cards with contents, the decision history, the comments of this version and replaced_by", async () => {
    const { turn, register, choose, ui, agent, detail } = setup();
    await turn();
    await register("a", {
      cards: [text("why", "理由"), text("how", "やり方")],
    });
    await ui("POST", `/sessions/${S}/actions/1/comments`, {
      card_id: 2,
      text: "how へ",
    });
    await ui("POST", `/sessions/${S}/actions/1/comments`, {
      card_id: 1,
      text: "why へ",
    });
    await ui("POST", `/sessions/${S}/actions/1/comments`, { text: "A1 へ" });
    await choose(1, "fix");
    await register("a2", {
      cards: [text("why", "直した理由")],
      replaces: { seq: 1, reason: "sent_back" },
    });
    await ui("POST", `/sessions/${S}/actions/2/comments`, { text: "A2 へ" });
    await ui("DELETE", `/sessions/${S}/comments/4`);

    expect(await detail(1)).toMatchObject({
      seq: 1,
      decisions: [
        {
          idx: 0,
          actor: "user",
          choice_key: "fix",
          kind: "withdrawn",
          reason: "sent_back",
          note: null,
          decided_at: NOW,
          decided_turn: 1,
        },
      ],
      comments: [{ comment_id: 1 }, { comment_id: 2 }, { comment_id: 3 }],
      replaced_by: 2,
    });
    expect(await detail(2)).toMatchObject({
      seq: 2,
      replaces_seq: 1,
      cards: [
        {
          key: "why",
          card_id: 3,
          changed: true,
          content: { parts: [{ part: "text", body: "直した理由" }] },
        },
        {
          key: "how",
          card_id: 2,
          changed: false,
          content: { parts: [{ part: "text", body: "やり方" }] },
        },
      ],
      decisions: [],
      comments: [
        {
          comment_id: 1,
          seq: 1,
          card_id: 2,
          text: "how へ",
          created_at: NOW,
          updated_at: null,
        },
      ],
      replaced_by: null,
    });
    expect(await agent.action(9)).toMatchObject({
      status: 404,
      body: { error: "item_not_found" },
    });
  });
});

describe("agent decisions", () => {
  it("records approval at the current turn and lets a later agent decision become the current state", async () => {
    const { turn, register, agent, detail } = setup();
    await turn();
    await register("a");
    await turn();
    expect(await agent.approve(1, {})).toEqual({
      ok: true,
      body: { decided_turn: 2 },
    });
    expect(
      await agent.withdraw(1, {
        reason: "unneeded",
      }),
    ).toEqual({ ok: true, body: { decided_turn: 2 } });
    expect((await detail(1)).decisions).toMatchObject([
      {
        idx: 0,
        actor: "agent",
        choice_key: null,
        kind: "approved",
        reason: null,
        note: null,
        decided_at: NOW,
        decided_turn: 2,
      },
      { idx: 1, actor: "agent", kind: "withdrawn", reason: "unneeded" },
    ]);
  });

  it("overrides the choice pressed on the screen, after which the screen can press again and the last row is the current state", async () => {
    const { turn, register, choose, agent, detail } = setup();
    await turn();
    await register("a");
    await choose(1, "ok");
    expect(
      await agent.approve(1, {
        partial: true,
        note: "A だけ",
      }),
    ).toMatchObject({ ok: true });
    expect(await choose(1, "no")).toMatchObject({ status: 200 });
    expect(
      ((await detail(1)).decisions as { actor: string; kind: string }[]).map(
        (d) => [d.actor, d.kind],
      ),
    ).toEqual([
      ["user", "approved"],
      ["agent", "partially_approved"],
      ["user", "withdrawn"],
    ]);
  });

  it("requires note for partial approval and returns action_not_found for an unknown seq", async () => {
    const { turn, register, agent } = setup();
    await turn();
    await register("a");
    expect(await agent.approve(1, { partial: true })).toMatchObject({
      status: 400,
      body: { field: "note" },
    });
    expect(await agent.approve(9, {})).toMatchObject({
      status: 404,
      body: { error: "action_not_found" },
    });
  });

  it("returns how many sent-backs in a row on a sent_back withdrawal", async () => {
    const { turn, register, choose, agent } = setup();
    await turn();
    await register("a");
    await choose(1, "fix");
    await register("a2", { replaces: { seq: 1, reason: "sent_back" } });
    expect(
      await agent.withdraw(2, {
        reason: "sent_back",
      }),
    ).toEqual({
      ok: true,
      body: { decided_turn: 1, sent_back_in_a_row: 2 },
    });
    await register("b");
    expect(
      await agent.withdraw(3, {
        reason: "unneeded",
      }),
    ).toEqual({ ok: true, body: { decided_turn: 1 } });
  });
});

describe("pending limits", () => {
  it("warns at PENDING_LIMITS.warn and rejects past PENDING_LIMITS.max, counting screen presses as decided", async () => {
    const { turn, register, choose } = setup();
    await turn();
    for (let i = 1; i < PENDING_LIMITS.warn; i++) {
      expect((await register(`a${i}`)).body).not.toHaveProperty("warning");
    }
    expect((await register("w")).body).toMatchObject({
      warning: { pending: PENDING_LIMITS.warn },
    });
    for (let i = PENDING_LIMITS.warn + 1; i <= PENDING_LIMITS.max; i++) {
      await register(`b${i}`);
    }
    expect(await register("over")).toMatchObject({
      status: 409,
      body: { error: "too_many_pending" },
    });
    await choose(1, "ok");
    expect((await register("again")).ok).toBe(true);
  });

  it("accepts a replacement at the limit", async () => {
    const { turn, register } = setup();
    await turn();
    for (let i = 1; i <= PENDING_LIMITS.max; i++) {
      await register(`a${i}`);
    }
    expect(
      await register("a1b", { replaces: { seq: 1, reason: "sent_back" } }),
    ).toMatchObject({
      ok: true,
      body: { warning: { pending: PENDING_LIMITS.max } },
    });
  });
});

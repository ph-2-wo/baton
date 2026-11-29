import { describe, expect, it } from "vitest";
import { racingCalls } from "./api-fixtures";
import { NOW, S, itemId, setup } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

describe("user requests re-issued after a withdrawn choice", () => {
  const CHOICES = [
    { key: "go", label: "分かった" },
    {
      key: "fix",
      label: "直してほしい",
      kind: "withdrawn",
      reason: "sent_back",
    },
    { key: "no", label: "やらない", kind: "withdrawn", reason: "rejected" },
  ];
  const replaces = (seq: number) => ({ seq, reason: "sent_back" });

  it("records the pressed choice's kind and reason, and hands them next turn with done false", async () => {
    const { turn, ui, agent, registerRequest } = setup();
    await turn();
    await registerRequest("t", { choices: CHOICES });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
        done: true,
        choice_key: "fix",
      }),
    ).toMatchObject({
      status: 200,
      body: {
        current: {
          actor: "user",
          choice_key: "fix",
          kind: "withdrawn",
          reason: "sent_back",
        },
      },
    });
    expect((await turn()).body).toMatchObject({
      pending_request_seqs: [],
      inbox: {
        request_done: [
          {
            seq: 1,
            done: false,
            choice_key: "fix",
            label: "直してほしい",
            kind: "withdrawn",
            reason: "sent_back",
          },
        ],
      },
    });
    expect((await agent.request(1)).body.choices).toMatchObject([
      { key: "go", kind: "completed" },
      { key: "fix", kind: "withdrawn", reason: "sent_back" },
      { key: "no", kind: "withdrawn", reason: "rejected" },
    ]);
  });

  it("re-issues a request on which a withdrawn choice was pressed, without adding a row to the original", async () => {
    const { turn, ui, agent, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("t", { choices: CHOICES });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "no",
    });
    expect(await registerRequest("t2", { replaces: replaces(1) })).toEqual({
      ok: true,
      body: { seq: 2, cards: [] },
    });
    expect(await requestDetail(1)).toMatchObject({
      replaced_by: 2,
      decisions: [
        {
          actor: "user",
          choice_key: "no",
          kind: "withdrawn",
          reason: "rejected",
        },
      ],
    });
    expect((await requestDetail(1)).decisions).toHaveLength(1);
    expect(await requestDetail(2)).toMatchObject({
      replaces_seq: 1,
      choices: [
        { key: "go", kind: "completed" },
        { key: "fix", kind: "withdrawn", reason: "sent_back" },
        { key: "no", kind: "withdrawn", reason: "rejected" },
      ],
    });
    expect((await agent.pending()).body.requests).toMatchObject([{ seq: 2 }]);
  });

  it("refuses to re-issue one pressed with a completed choice, one already re-issued, and one the agent decided", async () => {
    const { turn, ui, agent, registerRequest } = setup();
    await turn();
    for (const title of ["a", "b", "c"]) {
      await registerRequest(title, { choices: CHOICES });
    }
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "go",
    });
    expect(
      await registerRequest("a2", { replaces: replaces(1) }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, {
      done: true,
      choice_key: "fix",
    });
    expect((await registerRequest("b2", { replaces: replaces(2) })).ok).toBe(
      true,
    );
    expect(
      await registerRequest("b3", { replaces: replaces(2) }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
    await ui("PUT", `/sessions/${S}/user-requests/3/done`, {
      done: true,
      choice_key: "fix",
    });
    await agent.complete(3, {});
    expect(
      await registerRequest("c2", { replaces: replaces(3) }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
  });

  it("withdraws the original as the agent when the withdrawn choice was unset and the request is pending again", async () => {
    const { turn, ui, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("t", { choices: CHOICES });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "fix",
    });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: false });
    expect((await registerRequest("t2", { replaces: replaces(1) })).ok).toBe(
      true,
    );
    expect((await requestDetail(1)).decisions).toMatchObject([
      { actor: "user", kind: "withdrawn" },
      { actor: "user", kind: null },
      { actor: "agent", kind: "withdrawn", reason: "sent_back" },
    ]);
  });

  it("refuses the second of two re-issues of the same request racing after a withdrawn choice was pressed", async () => {
    const raw = migratedDatabase();
    const db = sqliteDb(raw);
    let armed = false;
    const racing = {
      ...db,
      async transaction(statements: Parameters<typeof db.transaction>[0]) {
        if (armed) {
          armed = false;
          raw.exec(
            `INSERT INTO items (session_id, item_kind, seq, title, type, question, replaces_id, created_at, created_turn) VALUES ('${S}', 'request', 2, 'other', 'work', NULL, ${itemId("request", 1)}, '${NOW}', 1)`,
          );
        }
        return db.transaction(statements);
      },
    };
    // raw.exec で実行する SQL は pending_item_keys を作り直さないので、setup の checkSync に false を渡す。
    const { agent } = setup(raw, () => racing, false);
    await agent.turn({ workspace: "o/r" });
    await agent.registerRequest({
      title: "t",
      choices: CHOICES,
    });
    raw.exec(
      `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, choice_key, kind, reason, decided_at, decided_turn) VALUES ('${S}', 'request', ${itemId("request", 1)}, 0, 'user', 'fix', 'withdrawn', 'sent_back', '${NOW}', 1)`,
    );
    armed = true;
    expect(
      await agent.registerRequest({
        title: "t2",
        replaces: replaces(1),
      }),
    ).toMatchObject({
      status: 409,
      body: { error: "replaces_not_pending" },
    });
    expect(
      raw
        .prepare(
          `SELECT COUNT(*) AS n FROM items WHERE replaces_id = ${itemId("request", 1)}`,
        )
        .get(),
    ).toEqual({ n: 1 });
  });

  it("rolls back the new request when the original gets decided by the agent in between", async () => {
    const { raw, agent, cutInOnce } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    await agent.registerRequest({ title: "t" });
    cutInOnce(
      `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, kind, decided_at, decided_turn, read_turn) VALUES ('${S}', 'request', ${itemId("request", 1)}, 0, 'agent', 'completed', '${NOW}', 1, 1)`,
    );
    expect(
      await agent.registerRequest({
        title: "t2",
        replaces: replaces(1),
      }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'request'")
        .get(),
    ).toEqual({
      n: 1,
    });
  });

  it("counts the send-backs in a chain of re-issued requests, and the count restarts after a withdrawal that is not sent_back", async () => {
    const { turn, ui, registerRequest } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "unclear",
    });
    expect(
      await registerRequest("r2", { replaces: replaces(1) }),
    ).toMatchObject({ ok: true, body: { seq: 2, sent_back_in_a_row: 1 } });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, {
      done: true,
      choice_key: "unclear",
    });
    expect(
      await registerRequest("r3", { replaces: replaces(2) }),
    ).toMatchObject({ ok: true, body: { seq: 3, sent_back_in_a_row: 2 } });
    expect(
      await registerRequest("r4", { replaces: { seq: 3, reason: "rejected" } }),
    ).toMatchObject({ ok: true, body: { seq: 4 } });
    await ui("PUT", `/sessions/${S}/user-requests/4/done`, {
      done: true,
      choice_key: "unclear",
    });
    expect(
      await registerRequest("r5", { replaces: replaces(4) }),
    ).toMatchObject({ ok: true, body: { seq: 5, sent_back_in_a_row: 1 } });
  });

  it("hands sent_back_in_a_row on the inbox row of a screen-pressed send-back, counting across a re-issue", async () => {
    const { turn, ui, registerRequest } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "unclear",
    });
    expect((await turn()).body.inbox).toMatchObject({
      request_done: [
        {
          seq: 1,
          kind: "withdrawn",
          reason: "sent_back",
          sent_back_in_a_row: 1,
        },
      ],
    });
    await registerRequest("r2", { replaces: replaces(1) });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, {
      done: true,
      choice_key: "unclear",
    });
    expect((await turn()).body.inbox).toMatchObject({
      request_done: [
        {
          seq: 2,
          kind: "withdrawn",
          reason: "sent_back",
          sent_back_in_a_row: 2,
        },
      ],
    });
    await registerRequest("r3", { type: "report" });
    await ui("PUT", `/sessions/${S}/user-requests/3/done`, {
      done: true,
      choice_key: "understood",
    });
    expect(
      ((await turn()).body.inbox as { request_done: object[] }).request_done[0],
    ).not.toHaveProperty("sent_back_in_a_row");
  });

  it("does not count a chain whose newest decision is not sent_back", async () => {
    const { turn, registerRequest } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    const r = await registerRequest("r2", {
      replaces: { seq: 1, reason: "rejected" },
    });
    expect(r.ok).toBe(true);
    expect(r.body).not.toHaveProperty("sent_back_in_a_row");
  });

  it("treats a report's 分かりにくい (kind withdrawn, reason sent_back) as a send-back that can be re-issued, and 分かった as done", async () => {
    const { turn, ui, registerRequest } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    await registerRequest("r", { type: "report" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "unclear",
    });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, {
      done: true,
      choice_key: "understood",
    });
    expect((await registerRequest("r1b", { replaces: replaces(1) })).ok).toBe(
      true,
    );
    expect(
      await registerRequest("r2b", { replaces: replaces(2) }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
  });
});

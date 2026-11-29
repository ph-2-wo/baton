import { describe, expect, it } from "vitest";
import { PENDING_LIMITS, TEXT_LIMITS } from "../shared/model/limits";
import { racingCalls } from "./api-fixtures";
import { NOW, S, setup, text } from "./helpers";

describe("user requests", () => {
  it("issues seq after the actions in one sequence, returns the cards like an action's registration, and lists pending ones without contents", async () => {
    const { turn, register, registerRequest, agent } = setup();
    await turn();
    await register("a");
    const flow = {
      key: "flow",
      part: "mermaid",
      title: "流れ",
      body: "flowchart TD\n  a --> b",
    };
    expect(
      await registerRequest("t", {
        question: "どれを選ぶか",
        cards: [text("how", "1. 開く", "手順"), flow],
      }),
    ).toEqual({
      ok: true,
      body: {
        seq: 2,
        cards: [
          { key: "how", card_id: 2, changed: true },
          { key: "flow", card_id: 3, changed: true },
        ],
      },
    });
    expect(await registerRequest("u")).toEqual({
      ok: true,
      body: { seq: 3, cards: [] },
    });
    expect((await agent.pending()).body.requests).toEqual([
      {
        seq: 2,
        title: "t",
        type: "work",
        question: "どれを選ぶか",
        choices: [],
        replaces_seq: null,
        created_at: NOW,
        created_turn: 1,
        cards: [
          {
            key: "how",
            card_id: 2,
            parts: ["text"],
            label: "手順",
            changed: true,
          },
          {
            key: "flow",
            card_id: 3,
            parts: ["mermaid"],
            label: "流れ",
            changed: true,
          },
        ],
      },
      {
        seq: 3,
        title: "u",
        type: "work",
        question: null,
        choices: [],
        replaces_seq: null,
        created_at: NOW,
        created_turn: 1,
        cards: [],
      },
    ]);
    expect((await agent.pending({ bodies: true })).body.requests).toMatchObject(
      [
        {
          cards: [
            {
              content: {
                title: "手順",
                parts: [{ part: "text", body: "1. 開く" }],
              },
            },
            {
              content: {
                title: "流れ",
                parts: [{ part: "mermaid", body: "flowchart TD\n  a --> b" }],
              },
            },
          ],
        },
        { cards: [] },
      ],
    );
  });

  it("warns about a long text card like an action, and never about the pending count", async () => {
    const { turn, registerRequest } = setup();
    await turn();
    for (let i = 1; i <= PENDING_LIMITS.max; i++) {
      expect((await registerRequest(`r${i}`)).body).not.toHaveProperty(
        "warning",
      );
    }
    expect(
      await registerRequest("long", {
        cards: [text("long", "あ".repeat(TEXT_LIMITS.warn + 1))],
      }),
    ).toEqual({
      ok: true,
      body: {
        seq: PENDING_LIMITS.max + 1,
        cards: [{ key: "long", card_id: 1, changed: true }],
        warning: {
          long_cards: [{ key: "long", index: 0, length: TEXT_LIMITS.warn + 1 }],
        },
      },
    });
  });

  it("records completion even after the screen's done, and lets later rows of either actor become the current state", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({ title: "t" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true });
    expect(
      await agent.complete(1, {
        note: "確かめた",
      }),
    ).toEqual({ ok: true, body: { decided_turn: 1 } });
    expect(
      await agent.withdrawRequest(1, {
        reason: "unneeded",
      }),
    ).toMatchObject({ ok: true });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: false }),
    ).toMatchObject({ status: 200 });
    expect(await agent.complete(9, {})).toMatchObject({
      status: 404,
      body: { error: "user_request_not_found" },
    });
  });

  it("withdraws a pending original on replace and refuses one marked done on the screen", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({ title: "t" });
    expect(
      await agent.registerRequest({
        title: "t2",
        replaces: { seq: 1, reason: "sent_back" },
      }),
    ).toEqual({
      ok: true,
      body: { seq: 2, cards: [], sent_back_in_a_row: 1 },
    });
    expect((await agent.pending()).body.requests).toMatchObject([
      { seq: 2, replaces_seq: 1 },
    ]);
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, { done: true });
    expect(
      await agent.registerRequest({
        title: "t3",
        replaces: { seq: 2, reason: "sent_back" },
      }),
    ).toMatchObject({
      status: 409,
      body: { error: "replaces_not_pending" },
    });
  });

  it("retries once when another registration took the same seq", async () => {
    const { agent, cutInOnce } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    cutInOnce(
      `INSERT INTO items (session_id, item_kind, seq, title, type, created_at, created_turn) VALUES ('${S}', 'request', 1, 'other', 'work', '${NOW}', 1);
       INSERT INTO cards (session_id, card_id, body) VALUES ('${S}', 1, '{"parts":[{"part":"text","body":"x"}]}')`,
    );
    expect(
      await agent.registerRequest({
        title: "t",
        cards: [text("why", "理由")],
      }),
    ).toEqual({
      ok: true,
      body: { seq: 2, cards: [{ key: "why", card_id: 2, changed: true }] },
    });
  });
});

describe("user requests with choices", () => {
  const CHOICES = [
    { key: "go", label: "続ける" },
    { key: "stop", label: "やめる", recommended: true },
  ];

  it("lists the choices on the pending request, in order, with recommended filled in", async () => {
    const { turn, agent } = setup();
    await turn();
    expect(
      await agent.registerRequest({
        title: "画面を見て",
        choices: CHOICES,
      }),
    ).toEqual({ ok: true, body: { seq: 1, cards: [] } });
    const expected = [
      {
        key: "go",
        label: "続ける",
        kind: "completed",
        reason: null,
        recommended: false,
      },
      {
        key: "stop",
        label: "やめる",
        kind: "completed",
        reason: null,
        recommended: true,
      },
    ];
    expect((await agent.pending()).body.requests).toMatchObject([
      { seq: 1, choices: expected },
    ]);
    expect((await agent.request(1)).body).toMatchObject({ choices: expected });
  });

  it("hands the pressed choice's key and label next turn, and hands its unset without them", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({
      title: "画面を見て",
      choices: CHOICES,
    });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
        done: true,
        choice_key: "stop",
      }),
    ).toMatchObject({
      status: 200,
      body: {
        current: { actor: "user", choice_key: "stop", kind: "completed" },
      },
    });
    expect((await turn()).body.inbox).toMatchObject({
      request_done: [
        {
          seq: 1,
          title: "画面を見て",
          done: true,
          choice_key: "stop",
          label: "やめる",
          kind: "completed",
          reason: null,
          decided_at: NOW,
        },
      ],
    });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "go",
    });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "stop",
    });
    expect((await turn()).body.inbox).toMatchObject({
      request_done: [
        { seq: 1, done: true, choice_key: "stop", label: "やめる" },
      ],
    });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: false });
    expect((await turn()).body.inbox).toMatchObject({
      request_done: [{ seq: 1, done: false, choice_key: null, label: null }],
    });
    expect((await agent.request(1)).body.decisions).toMatchObject([
      { choice_key: "stop" },
      { choice_key: "go" },
      { choice_key: "stop" },
      { choice_key: null, kind: null },
    ]);
  });

  it("refuses done without a key, with a key outside the choices, and a key on a request without choices", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({
      title: "選択肢付き",
      choices: CHOICES,
    });
    await agent.registerRequest({ title: "選択肢なし" });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true }),
    ).toMatchObject({ status: 400, body: { field: "choice_key" } });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
        done: true,
        choice_key: "nope",
      }),
    ).toMatchObject({ status: 400, body: { field: "choice_key" } });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/2/done`, {
        done: true,
        choice_key: "go",
      }),
    ).toMatchObject({ status: 400, body: { field: "choice_key" } });
    expect(
      await ui("PUT", `/sessions/${S}/user-requests/2/done`, { done: true }),
    ).toMatchObject({ status: 200 });
    expect((await agent.request(1)).body.decisions).toEqual([]);
  });

  it("carries the choices over to a replacing request when omitted, and removes them with null", async () => {
    const { turn, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("t", { choices: CHOICES });
    await registerRequest("t2", { replaces: { seq: 1, reason: "sent_back" } });
    expect(await requestDetail(2)).toMatchObject({
      choices: [{ key: "go" }, { key: "stop", recommended: true }],
    });
    await registerRequest("t3", {
      choices: null,
      replaces: { seq: 2, reason: "sent_back" },
    });
    expect(await requestDetail(3)).toMatchObject({ choices: [] });
  });
});

describe("replace a user request", () => {
  const cards = [
    text("why", "理由"),
    text("how", "やり方"),
    text("back", "設定値"),
  ];
  const replaces = { seq: 1, reason: "sent_back" };

  async function seeded() {
    const t = setup();
    await t.turn();
    await t.registerRequest("r", { cards, question: "どこまでできたか" });
    return t;
  }
  const keys = (body: Record<string, unknown>) =>
    (body.cards as { key: string; card_id: number; changed: boolean }[]).map(
      (c) => [c.key, c.card_id, c.changed],
    );

  it("withdraws a pending original, swaps only the sent card's content in place and carries the question over", async () => {
    const { registerRequest, requestDetail } = await seeded();
    const r = await registerRequest("r2", {
      cards: [text("how", "直したやり方")],
      replaces,
    });
    expect(r.ok).toBe(true);
    expect(keys(r.body)).toEqual([
      ["why", 1, false],
      ["how", 4, true],
      ["back", 3, false],
    ]);
    expect(r.body).toMatchObject({ sent_back_in_a_row: 1 });
    expect((await requestDetail(1)).decisions).toMatchObject([
      { actor: "agent", kind: "withdrawn", reason: "sent_back" },
    ]);
    const detail = await requestDetail(2);
    expect(detail).toMatchObject({
      question: "どこまでできたか",
      replaces_seq: 1,
    });
    expect(keys(detail)).toEqual([
      ["why", 1, false],
      ["how", 4, true],
      ["back", 3, false],
    ]);
  });

  it("reorders, removes and adds cards with order, and rejects a new key outside order", async () => {
    const { registerRequest } = await seeded();
    expect(
      await registerRequest("r2", { cards: [text("new", "x")], replaces }),
    ).toMatchObject({ status: 400, body: { field: "order" } });
    const r = await registerRequest("r2", {
      cards: [text("new", "足したもの")],
      order: ["back", "new"],
      replaces,
    });
    expect(keys(r.body)).toEqual([
      ["back", 3, false],
      ["new", 4, true],
    ]);
  });

  it("shows the comments on carried-over cards on the replacement, but not the comments on the whole request", async () => {
    const { ui, registerRequest, requestDetail } = await seeded();
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      card_id: 1,
      text: "理由へ",
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      card_id: 2,
      text: "やり方へ",
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      text: "全体へ",
    });
    await registerRequest("r2", {
      cards: [text("how", "直したやり方")],
      replaces,
    });
    expect((await requestDetail(2)).comments).toEqual([
      {
        comment_id: 1,
        seq: 1,
        card_id: 1,
        text: "理由へ",
        created_at: NOW,
        updated_at: null,
      },
    ]);
    expect((await requestDetail(1)).comments).toMatchObject([
      { comment_id: 1 },
      { comment_id: 2 },
      { comment_id: 3 },
    ]);
  });
});

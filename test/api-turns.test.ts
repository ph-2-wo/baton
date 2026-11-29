import { describe, expect, it } from "vitest";
import { STALE_TURNS } from "../shared/model/limits";
import { racingCalls } from "./api-fixtures";
import { NOW, S, action, itemId, setup, text } from "./helpers";

const EMPTY_INBOX = {
  choices: [],
  request_done: [],
  comments: [],
  request_comments: [],
};

describe("turns", () => {
  it("creates the session on the first turn and counts up, returning pending seqs and an empty inbox", async () => {
    const { turn, register, agent } = setup();
    expect(await turn()).toEqual({
      ok: true,
      body: {
        turn: 1,
        pending_seqs: [],
        pending_request_seqs: [],
        pending_report_seqs: [],
        pending_deferral_seqs: [],
        stale_turns: STALE_TURNS,
        stale_seqs: [],
        stale_request_seqs: [],
        inbox: EMPTY_INBOX,
      },
    });
    await register("a");
    await register("b");
    await agent.approve(1, {});
    expect((await turn()).body).toMatchObject({
      turn: 2,
      pending_seqs: [2],
      inbox: EMPTY_INBOX,
    });
  });

  it("returns the pending actions and requests registered STALE_TURNS or more turns ago as stale", async () => {
    const { turn, register, agent } = setup();
    await turn();
    await register("old");
    await agent.registerRequest({ title: "old request" });
    await turn();
    await register("new");
    await turn();
    expect((await turn()).body).toMatchObject({
      turn: 4,
      pending_seqs: [1, 3],
      pending_request_seqs: [2],
      stale_seqs: [1],
      stale_request_seqs: [2],
    });
  });

  it("records one row per turn with ts, or null when it is absent", async () => {
    const { raw, agent } = setup();
    const TS = "2026-10-13T10:00:00.000Z";
    await agent.turn({ workspace: "o/r" });
    await agent.turn({ workspace: "o/r", ts: TS });
    expect(
      raw.prepare("SELECT turn, started_at FROM turns ORDER BY turn").all(),
    ).toEqual([
      { turn: 1, started_at: null },
      { turn: 2, started_at: TS },
    ]);
  });

  it("rejects a malformed ts without counting the turn", async () => {
    const { raw, agent } = setup();
    expect(
      await agent.turn({
        workspace: "o/r",
        ts: "2026-10-13T10:00:00Z",
      }),
    ).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "ts" },
    });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({
      n: 0,
    });
  });
});

describe("inbox", () => {
  it("hands the choice pressed on the screen to the next turn once, with the choice's label, kind and reason", async () => {
    const { turn, register, choose } = setup();
    await turn();
    await register("a");
    await choose(1, "fix");
    const { body } = await turn();
    expect(body.inbox).toEqual({
      ...EMPTY_INBOX,
      choices: [
        {
          seq: 1,
          title: "a",
          choice_key: "fix",
          label: "直してほしい",
          kind: "withdrawn",
          reason: "sent_back",
          decided_at: NOW,
          sent_back_in_a_row: 1,
        },
      ],
    });
    expect(body.pending_seqs).toEqual([]);
    expect((await turn()).body.inbox).toEqual(EMPTY_INBOX);
  });

  it("hands only the newest press when pressed again, and an unset as nulls", async () => {
    const { turn, register, choose, detail } = setup();
    await turn();
    await register("a");
    await register("b");
    await choose(1, "ok");
    await choose(1, "no");
    await choose(2, "ok");
    await choose(2, null);
    const { body } = await turn();
    expect(body.inbox).toMatchObject({
      choices: [
        {
          seq: 1,
          choice_key: "no",
          label: "やらない",
          kind: "withdrawn",
          reason: "rejected",
        },
        { seq: 2, choice_key: null, label: null, kind: null, reason: null },
      ],
    });
    expect(body.pending_seqs).toEqual([2]);
    expect((await detail(1)).decisions as unknown[]).toHaveLength(2);
  });

  it("hands new, edited and deleted comments, and hands an edited one again after it was handed", async () => {
    const { turn, ui, register } = setup();
    await turn();
    await register("a", {
      cards: [text("why", "理由", "なぜ"), text("how", "やり方")],
    });
    const card = await ui("POST", `/sessions/${S}/actions/1/comments`, {
      card_id: 1,
      text: "ここが違う",
    });
    await ui("POST", `/sessions/${S}/actions/1/comments`, { text: "全体に" });
    expect((await turn()).body.inbox).toMatchObject({
      comments: [
        {
          comment_id: 1,
          seq: 1,
          title: "a",
          card: { key: "why", label: "なぜ" },
          text: "ここが違う",
          state: "new",
          at: NOW,
        },
        { comment_id: 2, seq: 1, card: null, text: "全体に", state: "new" },
      ],
    });
    expect(card.body).toMatchObject({ comment_id: 1 });
    await ui("PATCH", `/sessions/${S}/comments/1`, { text: "やっぱりここ" });
    await ui("DELETE", `/sessions/${S}/comments/2`);
    expect((await turn()).body.inbox).toMatchObject({
      comments: [
        { comment_id: 1, text: "やっぱりここ", state: "edited" },
        { comment_id: 2, text: "全体に", state: "deleted" },
      ],
    });
  });

  it("hands the request's done and its unset", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({ title: "設定値 を取る" });
    await agent.registerRequest({ title: "鍵を置く" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, { done: true });
    await ui("PUT", `/sessions/${S}/user-requests/2/done`, { done: false });
    const { body } = await turn();
    expect(body.inbox).toMatchObject({
      request_done: [
        { seq: 1, title: "設定値 を取る", done: true, decided_at: NOW },
        { seq: 2, title: "鍵を置く", done: false },
      ],
    });
    expect(body.pending_request_seqs).toEqual([2]);
  });

  it("hands comments on a request apart from those on actions, and hands an edited or deleted one again", async () => {
    const { turn, ui, agent, register } = setup();
    await turn();
    await register("a");
    await agent.registerRequest({
      title: "設定値 を取る",
      cards: [text("back", "設定値")],
    });
    await ui("POST", `/sessions/${S}/actions/1/comments`, {
      text: "アクションへ",
    });
    await ui("POST", `/sessions/${S}/user-requests/2/comments`, {
      text: "設定値 は abc",
    });
    const first = (await turn()).body;
    expect(first.inbox).toMatchObject({
      comments: [{ comment_id: 1, seq: 1, title: "a", text: "アクションへ" }],
      request_comments: [
        {
          comment_id: 2,
          seq: 2,
          title: "設定値 を取る",
          text: "設定値 は abc",
          state: "new",
          at: NOW,
        },
      ],
    });
    expect(first.pending_request_seqs).toEqual([2]);
    expect((await turn()).body.inbox).toEqual(EMPTY_INBOX);
    await ui("PATCH", `/sessions/${S}/comments/2`, { text: "設定値 は abd" });
    expect((await turn()).body.inbox).toMatchObject({
      comments: [],
      request_comments: [
        { comment_id: 2, text: "設定値 は abd", state: "edited" },
      ],
    });
    await ui("DELETE", `/sessions/${S}/comments/2`);
    expect((await turn()).body.inbox).toMatchObject({
      request_comments: [{ comment_id: 2, state: "deleted" }],
    });
  });

  it("hands a comment on a request's card with the card's key and label, and one on the whole request with card null", async () => {
    const { turn, ui, registerRequest } = setup();
    await turn();
    await registerRequest("設定値 を取る", {
      cards: [text("how", "開く", "手順"), text("plain", "本文だけ")],
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      card_id: 1,
      text: "開けない",
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      card_id: 2,
      text: "了解",
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      text: "全体へ",
    });
    expect((await turn()).body.inbox).toMatchObject({
      request_comments: [
        {
          comment_id: 1,
          seq: 1,
          card: { key: "how", label: "手順" },
          text: "開けない",
        },
        { comment_id: 2, seq: 1, card: { key: "plain" }, text: "了解" },
        { comment_id: 3, seq: 1, card: null, text: "全体へ" },
      ],
    });
  });

  it("returns a request with its decision history, its comments and replaced_by, decided or not", async () => {
    const { turn, ui, agent } = setup();
    await turn();
    await agent.registerRequest({
      title: "設定値 を取る",
      cards: [text("back", "設定値", "返してほしいもの")],
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      text: "設定値 は abc",
    });
    await ui("POST", `/sessions/${S}/user-requests/1/comments`, {
      text: "消す",
    });
    await ui("DELETE", `/sessions/${S}/comments/2`);
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true });
    expect(await agent.request(1)).toEqual({
      ok: true,
      body: {
        seq: 1,
        title: "設定値 を取る",
        type: "work",
        question: null,
        choices: [],
        replaces_seq: null,
        created_at: NOW,
        created_turn: 1,
        cards: [
          {
            key: "back",
            card_id: 1,
            parts: ["text"],
            label: "返してほしいもの",
            changed: true,
            content: {
              title: "返してほしいもの",
              parts: [{ part: "text", body: "設定値" }],
            },
          },
        ],
        decisions: [
          {
            idx: 0,
            actor: "user",
            choice_key: null,
            kind: "completed",
            reason: null,
            note: null,
            decided_at: NOW,
            decided_turn: 1,
          },
        ],
        comments: [
          {
            comment_id: 1,
            seq: 1,
            card_id: null,
            text: "設定値 は abc",
            created_at: NOW,
            updated_at: null,
          },
        ],
        replaced_by: null,
      },
    });
    await agent.registerRequest({ title: "鍵を置く" });
    await agent.registerRequest({
      title: "鍵を置く（直し）",
      replaces: { seq: 2, reason: "sent_back" },
    });
    expect((await agent.request(2)).body).toMatchObject({ replaced_by: 3 });
    expect(await agent.request(9)).toMatchObject({
      status: 404,
      body: { error: "item_not_found" },
    });
  });

  it("does not hand a press the agent already overrode", async () => {
    const { turn, register, choose, agent } = setup();
    await turn();
    await register("a");
    await choose(1, "ok");
    await agent.withdraw(1, {
      reason: "sent_back",
      note: "コメントでは直してほしいとのこと",
    });
    expect((await turn()).body.inbox).toEqual(EMPTY_INBOX);
  });

  it("hands every press it marks as received, even one pressed while the turn is being read", async () => {
    const { agent, cutIn } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    await agent.register(action("a"));
    let newest = "";
    cutIn((n) => {
      newest = `press-${n}`;
      return `INSERT INTO item_decisions (session_id, item_kind, item_id, idx, actor, choice_key, kind, decided_at, decided_turn) VALUES ('${S}', 'action', ${itemId("action", 1)}, ${n}, 'user', 'ok', 'approved', '${newest}', 1)`;
    });
    const first = await agent.turn({ workspace: "o/r" });
    cutIn(() => null);
    const next = await agent.turn({ workspace: "o/r" });
    const handed = [first, next].flatMap((r) =>
      (r.body.inbox as { choices: { decided_at: string }[] }).choices.map(
        (c) => c.decided_at,
      ),
    );
    expect(handed).toContain(newest);
  });
});

describe("turns: the session's workspace and origin", () => {
  const sessionRow = (raw: ReturnType<typeof setup>["raw"]) =>
    raw
      .prepare("SELECT workspace, agent, place FROM sessions WHERE id = ?")
      .get(S);

  it("keeps the workspace, agent and place of the first turn", async () => {
    const { raw, agent } = setup();
    await agent.turn({
      workspace: "o/r",
      agent: "codex",
      place: "local",
    });
    await agent.turn({
      workspace: "o/other",
      agent: "claude-code",
      place: "cloud",
    });
    expect(sessionRow(raw)).toEqual({
      workspace: "o/r",
      agent: "codex",
      place: "local",
    });
  });

  it("refuses the former name repository without counting the turn", async () => {
    const { raw, agent } = setup();
    expect(await agent.turn({ repository: "o/r" })).toMatchObject({
      status: 400,
      body: { field: "repository" },
    });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({
      n: 0,
    });
  });

  it("leaves agent and place empty when the turn has none, and fills them from a later turn", async () => {
    const { raw, agent } = setup();
    await agent.turn({ workspace: "o/r" });
    expect(sessionRow(raw)).toEqual({
      workspace: "o/r",
      agent: null,
      place: null,
    });
    await agent.turn({
      workspace: "o/r",
      agent: "someday-agent",
      place: "somewhere",
    });
    expect(sessionRow(raw)).toEqual({
      workspace: "o/r",
      agent: "someday-agent",
      place: "somewhere",
    });
  });
});

describe("page_url", () => {
  async function pending(uiUrl: string | undefined) {
    const { agent } = setup();
    await agent.turn({ workspace: "o/r" }, "a/b");
    return (await agent.pending(uiUrl === undefined ? {} : { uiUrl }, "a/b"))
      .body;
  }

  it("adds the session's page URL, encoding the session ID without doubling the slash", async () => {
    expect((await pending("https://ui.example.test/")).page_url).toBe(
      "https://ui.example.test/sessions/a%2Fb",
    );
    expect((await pending("HTTPS://ui.example.test")).page_url).toBe(
      "https://ui.example.test/sessions/a%2Fb",
    );
  });

  it("is absent when the UI URL is not set, not https, not a URL, or has more than the origin", async () => {
    for (const u of [
      undefined,
      "",
      "ui.example.test",
      "http://ui.example.test",
      "nope",
      "https://ui.example.test/x",
      "https://ui.example.test/?",
      "https://u:p@ui.example.test",
      "https://ui.example.test/#a",
    ]) {
      expect(await pending(u)).not.toHaveProperty("page_url");
    }
  });
});

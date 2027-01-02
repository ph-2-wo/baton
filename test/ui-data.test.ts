import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { handleRequest } from "../apps/ui/src/ui";
import { NOW, S, UI_ORIGIN, allow, setup, text } from "./helpers";
import { data, seeded } from "./ui-fixtures";

describe("data", () => {
  it("returns the screen data as JSON for the scope", async () => {
    const t = await seeded();
    await t.choose(1, "go");
    expect(await t.ui("GET", `/sessions/${S}/data`)).toMatchObject({
      status: 200,
      body: { actions: [], requests: [] },
    });
    const r = await t.ui("GET", `/sessions/${S}/data?scope=all`);
    expect(r).toMatchObject({
      status: 200,
      body: {
        turn: 1,
        workspace: "o/r",
        agent: "claude-code",
        place: "cloud",
        actions: [{ seq: 1, current: { choice_key: "go" }, editable: true }],
        requests: [],
      },
    });
    expect(await t.ui("GET", `/sessions/${S}/data?scope=x`)).toMatchObject({
      status: 400,
      body: { field: "scope" },
    });
    expect(await t.ui("GET", `/sessions/none/data`)).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
  });

  it("returns the cards of each action in order with their contents, and the choices", async () => {
    const t = await seeded();
    const a = itemAt((await data(t)).actions, 0);
    expect(a).toMatchObject({
      question: "この形でよいか？",
      title: "差分を見る",
      ok_forecast: "high",
      need_forecast: "mid",
      cards: [
        {
          label: "なぜ",
          content: {
            title: "なぜ",
            parts: [{ part: "text", body: "理由は **これ**\n<b>生</b>" }],
          },
        },
        {
          label: "src/<x>.ts",
          content: {
            parts: [
              { part: "diff", file: "src/<x>.ts", diff: " ctx\n-old\n+new\n" },
            ],
          },
        },
        {
          label: "流れ",
          content: {
            title: "流れ",
            parts: [{ part: "mermaid", body: "flowchart LR\n A --> B" }],
          },
        },
      ],
      choices: [
        { key: "go", recommended: true },
        { key: "back", recommended: false },
      ],
      current: null,
    });
  });

  it("returns a replacement with its changed cards in the old order, and not the replaced action", async () => {
    const t = await seeded();
    await t.choose(1, "back");
    await t.register("差分を見る", {
      cards: [{ key: "api", part: "diff", file: "src/<x>.ts", diff: "+newer" }],
      replaces: { seq: 1, reason: "sent_back" },
    });
    const { actions } = await data(t, "?scope=all");
    expect(actions.map((a) => a.seq)).toEqual([2]);
    expect(itemAt(actions, 0).replaces_seq).toBe(1);
    expect(itemAt(actions, 0).cards.map((c) => [c.label, c.changed])).toEqual([
      ["なぜ", false],
      ["src/<x>.ts", true],
      ["流れ", false],
    ]);
  });

  it("leaves the actions decided by the agent out unless scope=all, where they can still be pressed", async () => {
    const t = await seeded();
    await t.register("二つめ");
    await t.agent.approve(2, {});
    expect((await data(t)).actions.map((a) => a.seq)).toEqual([1]);
    const all = await data(t, "?scope=all");
    expect(all.actions.find((a) => a.seq === 2)).toMatchObject({
      current: { actor: "agent", kind: "approved" },
      editable: true,
    });
  });

  it("returns the requests with their question, their cards in order with contents, and the done state", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("設定値 を取る", {
      question: "設定値 を取れたか",
      cards: [
        text("how", "1. 開く\n2. 写す", "手順"),
        { key: "flow", part: "mermaid", body: "flowchart TD\n A --> B" },
      ],
    });
    await t.ui("PUT", `/sessions/${S}/user-requests/1/done`, { done: true });
    const all = await data(t, "?scope=all");
    expect(all.requests).toMatchObject([
      {
        seq: 1,
        title: "設定値 を取る",
        question: "設定値 を取れたか",
        cards: [
          {
            key: "how",
            label: "手順",
            content: {
              title: "手順",
              parts: [{ part: "text", body: "1. 開く\n2. 写す" }],
            },
          },
          {
            key: "flow",
            content: {
              parts: [{ part: "mermaid", body: "flowchart TD\n A --> B" }],
            },
          },
        ],
        current: { actor: "user", kind: "completed" },
      },
    ]);
    expect(all.actions).toEqual([]);
  });

  it("returns the type of each request so that the screen can mark a report", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("w");
    await t.registerRequest("r", { type: "report" });
    expect((await data(t, "?scope=all")).requests).toMatchObject([
      { seq: 1, type: "work" },
      { seq: 2, type: "report" },
    ]);
  });

  it("returns a replacing request and not the replaced request", async () => {
    const t = setup();
    await t.turn();
    await t.registerRequest("r", { cards: [text("why", "理由")] });
    await t.registerRequest("r2", {
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect((await data(t, "?scope=all")).requests.map((q) => q.seq)).toEqual([
      2,
    ]);
  });

  it("returns a request's choices and the pressed key with the screen data", async () => {
    const t = setup();
    await t.turn();
    await t.agent.registerRequest({
      title: "画面を見て",
      choices: [
        { key: "go", label: "続ける" },
        { key: "stop", label: "やめる" },
      ],
    });
    await t.ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "go",
    });
    const all = await data(t, "?scope=all");
    expect(all.requests).toMatchObject([
      {
        seq: 1,
        choices: [
          { key: "go", label: "続ける", recommended: false },
          { key: "stop", label: "やめる", recommended: false },
        ],
        current: { actor: "user", kind: "completed", choice_key: "go" },
      },
    ]);
  });

  it("lists the sessions for the ⋯ sheet, open ones first and then newest last turn first, with the open counts", async () => {
    const t = await seeded();
    await t.agent.turn(
      {
        workspace: "o/old",
        ts: "2098-01-01T00:00:00.000Z",
      },
      "session_yyy8",
    );
    await t.agent.turn(
      {
        workspace: "o/other",
        ts: "2099-01-01T00:00:00.000Z",
      },
      "session_zzz9",
    );
    expect((await data(t)).sessions).toEqual([
      { id: S, workspace: "o/r", open_actions: 1, open_requests: 0 },
      {
        id: "session_zzz9",
        workspace: "o/other",
        open_actions: 0,
        open_requests: 0,
      },
      {
        id: "session_yyy8",
        workspace: "o/old",
        open_actions: 0,
        open_requests: 0,
      },
    ]);
  });
});

describe("choice", () => {
  it("records the press as the user's decision with the choice's kind and reason, and unsets it with null", async () => {
    const t = await seeded();
    expect(await t.choose(1, "back")).toEqual({
      status: 200,
      body: {
        current: {
          idx: 0,
          actor: "user",
          choice_key: "back",
          kind: "withdrawn",
          reason: "sent_back",
          note: null,
          decided_at: NOW,
          decided_turn: 1,
        },
      },
    });
    expect((await t.choose(1, null)).body).toMatchObject({
      current: { idx: 1, choice_key: null, kind: null },
    });
    expect((await t.detail(1)).decisions).toMatchObject([
      { choice_key: "back" },
      { choice_key: null },
    ]);
  });

  it("rejects a key outside the choices, an unset with nothing pressed and an unknown action", async () => {
    const t = await seeded();
    expect(await t.choose(1, "ok")).toMatchObject({
      status: 400,
      body: { field: "key" },
    });
    expect(await t.choose(1, null)).toMatchObject({
      status: 400,
      body: { field: "key" },
    });
    expect(await t.choose(9, "go")).toMatchObject({
      status: 404,
      body: { error: "action_not_found" },
    });
    expect((await t.detail(1)).decisions).toEqual([]);
  });

  it("refuses writes without this page's Origin and writes nothing", async () => {
    const t = await seeded();
    for (const headers of [{}, { origin: "https://evil.example" }] as Record<
      string,
      string
    >[]) {
      const res = await handleRequest(
        new Request(`${UI_ORIGIN}/sessions/${S}/actions/1/choice`, {
          method: "PUT",
          headers,
          body: JSON.stringify({ key: "go" }),
        }),
        t.env(),
        allow,
        () => NOW,
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: "forbidden_origin" });
    }
    expect((await t.detail(1)).decisions).toEqual([]);
  });

  it("returns 405 for a wrong method", async () => {
    const t = await seeded();
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/choice`, { key: "go" }),
    ).toMatchObject({ status: 405, body: { error: "method_not_allowed" } });
  });
});

describe("comments", () => {
  it("adds a comment to a card of that version or to the action, and returns it", async () => {
    const t = await seeded();
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
        card_id: 2,
        text: "ここ",
      }),
    ).toEqual({
      status: 201,
      body: {
        comment_id: 1,
        seq: 1,
        card_id: 2,
        text: "ここ",
        created_at: NOW,
        updated_at: null,
      },
    });
    expect(
      (
        await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
          text: "全体",
        })
      ).body,
    ).toMatchObject({ comment_id: 2, card_id: null });
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
        card_id: 9,
        text: "x",
      }),
    ).toMatchObject({ status: 400, body: { field: "card_id" } });
    expect(
      await t.ui("POST", `/sessions/${S}/actions/9/comments`, { text: "x" }),
    ).toMatchObject({ status: 404 });
  });

  it("says an unknown action or request is not found even when a card_id is sent", async () => {
    const t = await seeded();
    expect(
      await t.ui("POST", `/sessions/${S}/actions/9/comments`, {
        card_id: 1,
        text: "x",
      }),
    ).toMatchObject({ status: 404, body: { error: "action_not_found" } });
    expect(
      await t.ui("POST", `/sessions/${S}/user-requests/9/comments`, {
        card_id: 1,
        text: "x",
      }),
    ).toMatchObject({ status: 404, body: { error: "user_request_not_found" } });
  });

  it("adds a comment to a request or a card of it, refuses a card of something else or an unknown request, and returns it in the screen data", async () => {
    const t = await seeded();
    await t.registerRequest("設定値 を取る", {
      cards: [text("back", "設定値", "返してほしいもの")],
    });
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
      text: "アクションへ",
    });
    expect(
      await t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
        text: "設定値 は abc",
      }),
    ).toEqual({
      status: 201,
      body: {
        comment_id: 2,
        seq: 2,
        card_id: null,
        text: "設定値 は abc",
        created_at: NOW,
        updated_at: null,
      },
    });
    expect(
      await t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
        card_id: 4,
        text: "カードへ",
      }),
    ).toMatchObject({
      status: 201,
      body: { comment_id: 3, seq: 2, card_id: 4 },
    });
    expect(
      await t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
        card_id: 1,
        text: "x",
      }),
    ).toMatchObject({ status: 400, body: { field: "card_id" } });
    expect(
      await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
        card_id: 4,
        text: "x",
      }),
    ).toMatchObject({ status: 400, body: { field: "card_id" } });
    expect(
      await t.ui("POST", `/sessions/${S}/user-requests/9/comments`, {
        text: "x",
      }),
    ).toMatchObject({ status: 404, body: { error: "user_request_not_found" } });
    const d = await data(t);
    expect(d.requests[0]).toMatchObject({
      chain_comments: [
        { comment_id: 2, text: "設定値 は abc" },
        { comment_id: 3, text: "カードへ" },
      ],
    });
    expect(itemAt(d.actions, 0).chain_comments).toEqual([
      expect.objectContaining({ text: "アクションへ" }),
    ]);
  });

  it("edits and deletes a comment, and refuses editing or deleting a deleted one", async () => {
    const t = await seeded();
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, { text: "a" });
    expect(
      await t.ui("PATCH", `/sessions/${S}/comments/1`, { text: "b" }),
    ).toEqual({ status: 200, body: { updated_at: NOW } });
    expect((await t.detail(1)).comments).toMatchObject([
      { text: "b", updated_at: NOW },
    ]);
    expect(await t.ui("DELETE", `/sessions/${S}/comments/1`)).toEqual({
      status: 200,
      body: { deleted_at: NOW },
    });
    expect((await t.detail(1)).comments).toEqual([]);
    expect(
      await t.ui("PATCH", `/sessions/${S}/comments/1`, { text: "c" }),
    ).toMatchObject({ status: 404, body: { error: "comment_not_found" } });
    expect(await t.ui("DELETE", `/sessions/${S}/comments/1`)).toMatchObject({
      status: 404,
    });
  });
});

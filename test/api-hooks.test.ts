import { describe, expect, it } from "vitest";
import { S, setup, text } from "./helpers";
import { hookClient } from "./hook-client";

const HOOK_TOOLS = ["user_prompt_submit", "stop", "message_display"];

describe("POST /hooks/mcp: the tool list", () => {
  it("lists the 3 hook tools, each visible only to the app, and /mcp lists none of them", async () => {
    const { toolsOf } = hookClient();
    const hooks = await toolsOf("/hooks/mcp");
    expect(hooks.map((h) => [h.name, h._meta])).toEqual(
      HOOK_TOOLS.map((name) => [name, { ui: { visibility: ["app"] } }]),
    );
    const agent = (await toolsOf("/mcp")).map((h) => h.name);
    expect(agent).toHaveLength(9);
    expect(agent.filter((n) => HOOK_TOOLS.includes(n))).toEqual([]);
  });

  it("refuses an agent tool name on the hook endpoint", async () => {
    const { call } = hookClient();
    const r = await call("item_list", {});
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toContain("Unknown hook tool: item_list");
  });
});

describe("user_prompt_submit: the session's workspace", () => {
  it.each([
    ["/home/user/example-repo", "example-repo"],
    ["/home/user/example-repo/", "example-repo"],
    ["C:\\work\\example-repo", "example-repo"],
    [" /home/user/other-repo ", "other-repo"],
  ])("uses the last part of cwd %j, without an owner", async (cwd, name) => {
    const { prompt, workspace } = hookClient();
    expect((await prompt(cwd)).isError).toBe(false);
    expect(workspace()).toBe(name);
  });

  // `${cwd}` を入れるのは、mcp_tool の hook の input で `${path}` の substitution が効かないと、その文字のまま届くため。
  it.each(["/", `\${cwd}`, "/home/user/作業", ""])(
    "records unknown, and does not refuse the turn, when cwd %j is not a workspace name",
    async (cwd) => {
      const { prompt, workspace } = hookClient();
      expect((await prompt(cwd)).isError).toBe(false);
      expect(workspace()).toBe("unknown");
    },
  );

  it("records unknown when cwd is not sent either", async () => {
    const { call, workspace } = hookClient();
    expect((await call("user_prompt_submit", {})).isError).toBe(false);
    expect(workspace()).toBe("unknown");
  });

  it.each(["/", "/home/user/my work", "/home/user/作業", "/home/user/other"])(
    "counts the turn, delivers the screen's reply and keeps the workspace after cwd moves to %j",
    async (cwd) => {
      const { t, prompt, workspace, contextOf } = hookClient();
      await prompt("/home/user/example-repo");
      await t.register("a");
      await t.choose(1, "ok");
      const r = await prompt(cwd);
      expect(r.isError).toBe(false);
      expect(contextOf(r.json)).toContain(
        "Choices pressed on the screen (already recorded as decisions):",
      );
      expect(workspace()).toBe("example-repo");
      expect(
        t.raw.prepare("SELECT MAX(turn) AS turn FROM turns").get(),
      ).toEqual({ turn: 2 });
    },
  );

  it("records agent and place when given, and leaves them null when absent", async () => {
    const given = hookClient();
    await given.prompt(undefined, { agent: "claude-code", place: "cloud" });
    expect(given.origin()).toEqual({ agent: "claude-code", place: "cloud" });
    const absent = hookClient();
    await absent.prompt();
    expect(absent.origin()).toEqual({ agent: null, place: null });
  });

  it("fills agent and place from a later turn only while they are null", async () => {
    const { prompt, origin } = hookClient();
    await prompt();
    await prompt(undefined, { agent: "claude-code", place: "cloud" });
    expect(origin()).toEqual({ agent: "claude-code", place: "cloud" });
    await prompt(undefined, { agent: "codex", place: "local" });
    expect(origin()).toEqual({ agent: "claude-code", place: "cloud" });
  });

  it.each([{ agent: "" }, { place: "" }, { agent: 1 }])(
    "refuses a turn whose origin %j is not a non-empty string",
    async (extra) => {
      const { prompt } = hookClient();
      expect((await prompt(undefined, extra)).isError).toBe(true);
    },
  );

  it("tells how to send the session when the header is missing", async () => {
    const { prompt } = hookClient(setup(), { session: null });
    const r = await prompt();
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toContain("x-next-action-session-id");
  });
});

describe("user_prompt_submit: the turn and its context", () => {
  it("records the start of each turn", async () => {
    const { t, prompt } = hookClient();
    await prompt();
    await prompt();
    expect(
      t.raw.prepare("SELECT turn, started_at FROM turns ORDER BY turn").all(),
    ).toEqual([
      {
        turn: 1,
        started_at: "2026-10-07T01:23:45.678Z",
      },
      {
        turn: 2,
        started_at: "2026-10-07T01:23:45.678Z",
      },
    ]);
  });

  it("returns {} when nothing is pending and nothing came from the screen", async () => {
    const { prompt } = hookClient();
    expect(await prompt()).toMatchObject({ isError: false, json: {} });
  });

  it("names the pending actions, work, reports and deferrals and the tools that settle them", async () => {
    const { t, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.registerRequest("work");
    await t.registerRequest("report", { type: "report" });
    await t.agent.registerDeferral({
      title: "later",
      revisit_when: "w",
    });
    const r = await prompt();
    expect(r.json).toMatchObject({
      hookSpecificOutput: { hookEventName: "UserPromptSubmit" },
    });
    const lines = contextOf(r.json)?.split("\n") ?? [];
    const heads = [
      "Pending next actions: N1",
      "Work requested from the user (not done): N2",
      "Reports for the user to confirm (not done): N3",
      "Deferrals: 1",
    ];
    expect(lines.filter((l) => heads.includes(l))).toEqual(heads);
    expect(lines.at(-1)).toBe("Read the contents with item_list.");
    expect(contextOf(r.json)).toContain("item_settle (outcome completed)");
    expect(contextOf(r.json)).not.toContain("na.mjs");
  });

  it("hands a choice pressed on the screen once, before the pending items", async () => {
    const { t, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.register("b");
    await t.choose(1, "ok");
    const first = contextOf((await prompt()).json) ?? "";
    expect(first.split("\n").slice(0, 2)).toEqual([
      "Choices pressed on the screen (already recorded as decisions):",
      '- N1 a: "ok" (approved)',
    ]);
    expect(first).toContain("Pending next actions: N2");
    expect(contextOf((await prompt()).json)).not.toContain("N1");
  });

  it("hands comments with their card, and says a deleted one is taken back", async () => {
    const { t, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a", {
      cards: [text("why", "理由", "なぜ")],
    });
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
      card_id: 1,
      text: "ここが違う",
    });
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, { text: "全体" });
    await t.ui("DELETE", `/sessions/${S}/comments/2`);
    const context = contextOf((await prompt()).json) ?? "";
    expect(context).toContain("- N1 a card why (なぜ): ここが違う");
    expect(context).toContain("- N1 a (whole item) (deleted): 全体");
    expect(context).toContain(
      "A (deleted) comment was taken back; do not act on it.",
    );
  });

  it("cuts a long comment to 400 characters", async () => {
    const { t, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, {
      text: "あ".repeat(401),
    });
    const context = contextOf((await prompt()).json) ?? "";
    expect(context).toContain(`(whole item): ${"あ".repeat(400)}…\n`);
  });
});

describe("stop", () => {
  it.each(["true", true, "false", false])(
    "prompts for the next step even when stop_hook_active is %j, and returns {} at the next stop of the same turn",
    async (active) => {
      const { prompt, call } = hookClient();
      await prompt();
      expect(await call("stop", { stop_hook_active: active })).toMatchObject({
        json: { hookSpecificOutput: { hookEventName: "Stop" } },
      });
      expect(await call("stop", { stop_hook_active: active })).toMatchObject({
        isError: false,
        json: {},
      });
    },
  );

  it("prompts again at the stop of the next turn", async () => {
    const { prompt, call } = hookClient();
    await prompt();
    await call("stop", { stop_hook_active: "false" });
    await prompt();
    expect(await call("stop", { stop_hook_active: "false" })).toMatchObject({
      json: { hookSpecificOutput: { hookEventName: "Stop" } },
    });
  });

  it("returns {} when the turn has no row, since there is no turn to count the prompt in", async () => {
    const { t, prompt, call } = hookClient();
    await prompt();
    t.raw.exec("DELETE FROM turns");
    expect(await call("stop", { stop_hook_active: "false" })).toMatchObject({
      isError: false,
      json: {},
    });
  });

  it("refuses a stop_hook_active that was not substituted, so the reply is not continued", async () => {
    const { prompt, call } = hookClient();
    await prompt();
    // literal の値にするのは、mcp_tool の hook の input で `${path}` の substitution が効かないと、その文字のまま届くため。
    const literal = `\${stop_hook_active}`;
    const r = await call("stop", { stop_hook_active: literal });
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toContain("field: stop_hook_active");
  });

  it("returns {} while an action or work is pending", async () => {
    const { t, prompt, call } = hookClient();
    await prompt();
    await t.registerRequest("work");
    expect(await call("stop", { stop_hook_active: "false" })).toMatchObject({
      json: {},
    });
  });

  it("prompts for the next step by the tool names when nothing is pending", async () => {
    const { prompt, call, contextOf } = hookClient();
    await prompt();
    const r = await call("stop", { stop_hook_active: "false" });
    expect(r.json).toMatchObject({
      hookSpecificOutput: { hookEventName: "Stop" },
    });
    const lines = contextOf(r.json)?.split("\n") ?? [];
    expect(lines[0]).toBe(
      "There are no pending next actions and no work requested from the user.",
    );
    expect(lines.slice(2, 6)).toEqual([
      "- what needs the user's approval: an action with action_create",
      "- what you ask the user to do outside the conversation: a request with request_create (type work)",
      "- findings, finished work or an answer to a question that went only into the chat: a request with request_create (type report)",
      "- what you decided to do later rather than now: a deferral with deferral_create. A deferral is not shown to the user, so it does not count as submitting.",
    ]);
    expect(lines.join("\n")).not.toContain("Deferrals");
  });

  it("names the pending reports and counts the deferrals when only those are left", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.registerRequest("report", { type: "report" });
    await t.agent.registerDeferral({
      title: "later",
      revisit_when: "w",
    });
    const context = contextOf(
      (await call("stop", { stop_hook_active: false })).json,
    );
    expect(context).toContain("Only reports to confirm (N1) are pending");
    expect(context).toContain("Deferrals: 1");
  });
});

describe("stop: what the user did on the screen during the turn", () => {
  const CHOICES =
    "Choices pressed on the screen (already recorded as decisions):";
  const stop = (call: ReturnType<typeof hookClient>["call"], active = true) =>
    call("stop", { stop_hook_active: active });

  it.each(["true", true, "false", false])(
    "hands a choice pressed during the turn when stop_hook_active is %j",
    async (active) => {
      const { t, prompt, call, contextOf } = hookClient();
      await prompt();
      await t.register("a");
      await t.choose(1, "ok");
      const r = await call("stop", { stop_hook_active: active });
      expect(r.json).toMatchObject({
        hookSpecificOutput: { hookEventName: "Stop" },
      });
      expect(contextOf(r.json)?.split("\n").slice(0, 2)).toEqual([
        CHOICES,
        '- N1 a: "ok" (approved)',
      ]);
    },
  );

  it("hands the reply and the prompt to continue together when nothing is pending", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    const context = contextOf((await stop(call, false)).json) ?? "";
    expect(context).toContain('- N1 a: "ok" (approved)');
    expect(context).toContain("There are no pending next actions");
    expect(context.indexOf(CHOICES)).toBeLessThan(
      context.indexOf("There are no pending next actions"),
    );
  });

  it("prompts once at the stop after a reply, and not at the one after that", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    await stop(call);
    expect(contextOf((await stop(call)).json)).toContain(
      "There are no pending next actions",
    );
    expect(await stop(call)).toMatchObject({ json: {} });
  });

  it("hands only the reply, without the pending items or the prompt to continue", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.register("b");
    await t.choose(1, "ok");
    const context = contextOf((await stop(call, false)).json) ?? "";
    expect(context).toContain('- N1 a: "ok" (approved)');
    expect(context).not.toContain("Pending next actions");
    expect(context).not.toContain("Read the contents with item_list.");
    expect(context).not.toContain("There are no pending next actions");
  });

  it("hands a reply once: not again at a later stop, nor at the next turn's start", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    expect(contextOf((await stop(call)).json)).toContain(CHOICES);
    expect(contextOf((await stop(call)).json) ?? "").not.toContain(CHOICES);
    expect(await prompt()).toMatchObject({ json: {} });
  });

  it("hands at a later stop only what came after the earlier stop handed its reply", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.register("b");
    await t.choose(1, "ok");
    await stop(call);
    await t.choose(2, "ok");
    const context = contextOf((await stop(call)).json) ?? "";
    expect(context).toContain('- N2 b: "ok" (approved)');
    expect(context).not.toContain("N1");
  });

  it("hands a comment again, as edited, when it was edited after a stop handed it", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.ui("POST", `/sessions/${S}/actions/1/comments`, { text: "前" });
    expect(contextOf((await stop(call)).json)).toContain(
      "- N1 a (whole item): 前",
    );
    await t.ui("PATCH", `/sessions/${S}/comments/1`, { text: "後" });
    expect(contextOf((await stop(call)).json)).toContain(
      "- N1 a (whole item) (edited): 後",
    );
  });

  it("does not hand at a stop what the turn's start already handed", async () => {
    const { t, prompt, call, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    await prompt();
    expect(contextOf((await stop(call)).json) ?? "").not.toContain(CHOICES);
  });
});

describe("message_display", () => {
  const LINK = "[このセッションのネクストアクションを開く]";

  it("returns {} for a chunk that is not the last, and for the last when nothing is pending", async () => {
    const { t, prompt, call } = hookClient();
    await prompt();
    expect(
      await call("message_display", { final: "true", delta: "done" }),
    ).toMatchObject({ json: {} });
    await t.register("a");
    expect(
      await call("message_display", { final: "false", delta: "x" }),
    ).toMatchObject({ json: {} });
  });

  it("appends the screen link, then the requests (reports marked) and the actions, to the last chunk", async () => {
    const { t, prompt, call } = hookClient(setup(), {
      uiUrl: "https://ui.example.test",
    });
    await prompt();
    await t.register("act");
    await t.registerRequest("rep", { type: "report" });
    await t.registerRequest("work");
    const r = await call("message_display", { final: "true", delta: "done" });
    expect(r.json).toEqual({
      hookSpecificOutput: {
        hookEventName: "MessageDisplay",
        displayContent: `done\n\n${LINK}(<https://ui.example.test/sessions/${S}>)\n\n- **N2**（報告） rep\n- **N3** work\n- **N1** act\n`,
      },
    });
  });

  it("appends only the list, after a single newline, when the UI URL is not set and the delta ends a line", async () => {
    const { t, prompt, call } = hookClient();
    await prompt();
    await t.register("act");
    const r = await call("message_display", { final: true, delta: "done\n" });
    expect(r.json).toEqual({
      hookSpecificOutput: {
        hookEventName: "MessageDisplay",
        displayContent: "done\n\n- **N1** act\n",
      },
    });
  });
});

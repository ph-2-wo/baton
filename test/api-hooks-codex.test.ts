import { describe, expect, it } from "vitest";
import { S, setup } from "./helpers";
import { hookClient } from "./hook-client";

describe("the session without the header", () => {
  const CODEX = "019f-codex-session";
  const metaOf = (id: string) => ({
    "x-codex-turn-metadata": { session_id: id },
  });
  const sessionRows = (t: ReturnType<typeof setup>) =>
    t.raw.prepare("SELECT id FROM sessions ORDER BY id").all();

  it("takes the session from the input session_id of user_prompt_submit", async () => {
    const t = setup();
    const { prompt } = hookClient(t, { session: null });
    expect((await prompt(undefined, { session_id: CODEX })).isError).toBe(
      false,
    );
    expect(sessionRows(t)).toEqual([{ id: CODEX }]);
  });

  it("prefers the input session_id over the header", async () => {
    const t = setup();
    const { prompt } = hookClient(t);
    await prompt(undefined, { session_id: CODEX });
    expect(sessionRows(t)).toEqual([{ id: CODEX }]);
  });

  it("takes the session from params._meta when neither the header nor the input has it", async () => {
    const t = setup();
    const { rpc } = hookClient(t, { session: null });
    await rpc("/hooks/mcp", "tools/call", {
      name: "user_prompt_submit",
      arguments: {},
      _meta: metaOf(CODEX),
    });
    expect(sessionRows(t)).toEqual([{ id: CODEX }]);
  });

  it("prefers the header over params._meta", async () => {
    const t = setup();
    const { rpc } = hookClient(t);
    await rpc("/hooks/mcp", "tools/call", {
      name: "user_prompt_submit",
      arguments: {},
      _meta: metaOf(CODEX),
    });
    expect(sessionRows(t)).toEqual([{ id: S }]);
  });

  it("does not take a session from an unknown _meta key", async () => {
    const { rpc } = hookClient(setup(), { session: null });
    const r = await rpc("/hooks/mcp", "tools/call", {
      name: "user_prompt_submit",
      arguments: {},
      _meta: { other: { session_id: CODEX } },
    });
    expect(r.result?.isError).toBe(true);
    expect(r.result?.content?.[0]?.text).toContain("x-baton-session-id");
  });
});

describe("stop: the output form of each agent", () => {
  const replied = async (agent?: string) => {
    const h = hookClient();
    await h.prompt();
    await h.t.register("a");
    await h.t.choose(1, "ok");
    return h.call("stop", {
      stop_hook_active: "false",
      ...(agent === undefined ? {} : { agent }),
    });
  };

  it("returns a block decision with the reason for codex, for the reply and for the prompt to continue", async () => {
    const reply = await replied("codex");
    expect(reply.json).toMatchObject({ decision: "block" });
    expect(
      (reply.json as { reason: string }).reason.split("\n").slice(0, 1),
    ).toEqual([
      "Choices pressed on the screen (already recorded as decisions):",
    ]);
    const h = hookClient();
    await h.prompt();
    const nudge = await h.call("stop", {
      stop_hook_active: "false",
      agent: "codex",
    });
    expect(nudge.json).toMatchObject({ decision: "block" });
    expect((nudge.json as { reason: string }).reason).toContain(
      "action_create",
    );
  });

  it.each([undefined, "claude-code"])(
    "keeps additionalContext when agent is %j",
    async (agent) => {
      const r = await replied(agent);
      expect(r.json).toMatchObject({
        hookSpecificOutput: { hookEventName: "Stop" },
      });
    },
  );

  it("returns {} for codex when stop_hook_active is true and nothing came from the screen", async () => {
    const h = hookClient();
    await h.prompt();
    expect(
      await h.call("stop", { stop_hook_active: "true", agent: "codex" }),
    ).toMatchObject({ isError: false, json: {} });
  });

  it("takes the session from the input session_id", async () => {
    const t = setup();
    const h = hookClient(t, { session: null });
    await h.prompt(undefined, { session_id: S });
    const r = await h.call("stop", {
      stop_hook_active: "false",
      agent: "codex",
      session_id: S,
    });
    expect(r.isError).toBe(false);
  });
});

describe("user_prompt_submit: a call from a subagent", () => {
  const CHILD = "019f-codex-child";
  // 画面の返事が渡っていない状態で _meta 付きの呼び出しを1回し、その後に親の発言を1回する。
  const callThenPrompt = async (agent: string | undefined, meta: unknown) => {
    const { t, rpc, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    const called = await rpc("/hooks/mcp", "tools/call", {
      name: "user_prompt_submit",
      arguments: {
        session_id: S,
        prompt: "do it",
        ...(agent === undefined ? {} : { agent }),
      },
      ...(meta === undefined ? {} : { _meta: meta }),
    });
    const next = await prompt();
    return {
      called: called.result?.content?.[0]?.text,
      next: contextOf(next.json) ?? "",
      prompts: t.raw
        .prepare("SELECT prompt FROM turns WHERE turn > 1 ORDER BY turn")
        .all(),
    };
  };
  const REPLY = '- N1 a: "ok" (approved)';

  it("records nothing and leaves the user's reply for the main agent", async () => {
    const r = await callThenPrompt("codex", { threadId: CHILD });
    expect(r.called).toBe("{}");
    expect(r.next).toContain(REPLY);
    expect(r.prompts).toEqual([{ prompt: null }]);
  });

  it.each([
    ["the thread is the session", "codex", { threadId: S }],
    ["the client sends no thread", "codex", undefined],
    ["the thread is not a string", "codex", { threadId: 1 }],
    ["agent is absent", undefined, { threadId: CHILD }],
    ["agent is claude-code", "claude-code", { threadId: CHILD }],
  ])("records the turn when %s", async (_, agent, meta) => {
    const r = await callThenPrompt(agent, meta);
    expect(r.called).toContain(REPLY.replaceAll('"', String.raw`\"`));
    expect(r.next).not.toContain(REPLY);
    expect(r.prompts).toEqual([{ prompt: "do it" }, { prompt: null }]);
  });
});

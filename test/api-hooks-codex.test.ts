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
    expect(r.result?.content?.[0]?.text).toContain("x-next-action-session-id");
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

  it("returns the reply and the prompt to continue in one reason for codex", async () => {
    const r = await replied("codex");
    const reason = (r.json as { reason: string }).reason;
    expect(r.json).toMatchObject({ decision: "block" });
    expect(reason).toContain('- N1 a: "ok" (approved)');
    expect(reason).toContain("action_create");
  });

  it("prompts once for codex even when stop_hook_active is true, then returns {} in the same turn", async () => {
    const h = hookClient();
    await h.prompt();
    const first = await h.call("stop", {
      stop_hook_active: "true",
      agent: "codex",
    });
    expect(first.json).toMatchObject({ decision: "block" });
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

import { describe, expect, it } from "vitest";
import { PROMPT_LIMITS } from "../shared/model/limits";
import { hookClient } from "./hook-client";

describe("user_prompt_submit: the prompt", () => {
  // 画面の返事がある状態で2つ目のターンを始め、そのターンの行と文脈を返す。
  const turnWith = async (extra: Record<string, unknown>) => {
    const { t, prompt, contextOf } = hookClient();
    await prompt();
    await t.register("a");
    await t.choose(1, "ok");
    const r = await prompt(undefined, extra);
    return {
      context: contextOf(r.json),
      rows: t.raw
        .prepare(
          "SELECT turn, prompt, prompt_omitted FROM turns WHERE turn > 1",
        )
        .all(),
    };
  };
  const expectTurn = async (
    extra: Record<string, unknown>,
    stored: string | null,
    omitted: 0 | 1,
  ) => {
    const { context, rows } = await turnWith(extra);
    expect(context).toContain('- N1 a: "ok" (approved)');
    expect(rows).toEqual([
      { turn: 2, prompt: stored, prompt_omitted: omitted },
    ]);
  };
  const AGENT_MESSAGE = '<agent-message from="a">\ndone\n</agent-message>';
  const NOTIFICATION =
    "<task-notification>\n<status>completed</status>\n</task-notification>";

  it.each([
    ["absent", undefined],
    ["empty", ""],
    ["not a string", 1],
  ])("stores no text when the prompt is %s", async (_, prompt) => {
    await expectTurn({ agent: "claude-code", prompt }, null, 0);
  });

  it("stores what the user typed as it is, with line breaks and quotes", async () => {
    const typed = ` 1行目 "引用" 'q'\n\n2行目\n`;
    await expectTurn({ agent: "claude-code", prompt: typed }, typed, 0);
  });

  it.each([AGENT_MESSAGE, NOTIFICATION])(
    "drops the text of claude-code's input that no person typed: %j",
    async (prompt) => {
      await expectTurn({ agent: "claude-code", prompt }, null, 1);
    },
  );

  it.each([
    '<agent-message from="a"> とは何ですか',
    "<task-notification> が出ました",
    "これは </agent-message>",
    `これを見て\n${AGENT_MESSAGE}`,
    `${NOTIFICATION}\nこれは何ですか`,
    "<agent-message from=a></task-notification>",
  ])(
    "keeps text that does not both start and end as one mark does: %j",
    async (prompt) => {
      await expectTurn({ agent: "claude-code", prompt }, prompt, 0);
    },
  );

  const HEARTBEAT =
    "<heartbeat>\n  <automation_id>a</automation_id>\n  <current_time_iso>2026-12-28T00:00:00Z</current_time_iso>\n  <instructions>\ncheck\n  </instructions>\n</heartbeat>\n";

  it("drops the text of codex's scheduled heartbeat", async () => {
    await expectTurn({ agent: "codex", prompt: HEARTBEAT }, null, 1);
  });

  it.each([
    "<heartbeat>what is this</heartbeat>\n",
    `${HEARTBEAT}what is this`,
    `look at this\n${HEARTBEAT}`,
  ])("keeps text that is not a whole heartbeat: %j", async (prompt) => {
    await expectTurn({ agent: "codex", prompt }, prompt, 0);
  });

  it.each([undefined, "codex", "constructor"])(
    "keeps marked text when agent is %j",
    async (agent) => {
      await expectTurn({ agent, prompt: NOTIFICATION }, NOTIFICATION, 0);
    },
  );

  // "あ" は UTF-8 で 3 bytes。
  const atLimit =
    "あ".repeat(Math.floor(PROMPT_LIMITS.bytes / 3)) +
    "a".repeat(PROMPT_LIMITS.bytes % 3);

  it("stores a text of exactly the byte limit", async () => {
    await expectTurn({ prompt: atLimit }, atLimit, 0);
  });

  it("stores no text over the byte limit", async () => {
    await expectTurn({ prompt: `${atLimit}a` }, null, 0);
  });
});

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { textResult } from "../mcp/results";

type HookEvent =
  "SessionStart" | "UserPromptSubmit" | "Stop" | "MessageDisplay";

export const NOTHING = textResult("{}");

export const hookOutput = (
  hookEventName: HookEvent,
  field: "additionalContext" | "displayContent",
  value: string,
): CallToolResult =>
  textResult(
    JSON.stringify({ hookSpecificOutput: { hookEventName, [field]: value } }),
  );

// Stop の出力の形は、agent ごとに違う。
// Codex CLI は hookSpecificOutput を受けずに hook を失敗にし、decision が block なら reason を次の入力にして続ける。
// Claude Code は decision が block だとエラーの通知を出すので、additionalContext を使う。
const STOP_FORMS: Record<string, (value: string) => object> = {
  codex: (reason) => ({ decision: "block", reason }),
};

export const stopOutput = (
  agent: string | undefined,
  value: string,
): CallToolResult => {
  const form =
    agent !== undefined && Object.hasOwn(STOP_FORMS, agent)
      ? STOP_FORMS[agent]
      : undefined;
  return form === undefined
    ? hookOutput("Stop", "additionalContext", value)
    : textResult(JSON.stringify(form(value)));
};

// mcp_tool の hook の input の `${...}` の置換は文字列の値で届くが、boolean で届いても読む。
export const flag = (message: string) =>
  z.union([z.boolean(), z.enum(["true", "false"])], { error: message });

export const isTrue = (v: boolean | "true" | "false") =>
  v === true || v === "true";

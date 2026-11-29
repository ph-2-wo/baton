import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { textResult } from "../mcp/results";

type HookEvent = "UserPromptSubmit" | "Stop" | "MessageDisplay";

export const NOTHING = textResult("{}");

export const hookOutput = (
  hookEventName: HookEvent,
  field: "additionalContext" | "displayContent",
  value: string,
): CallToolResult =>
  textResult(
    JSON.stringify({ hookSpecificOutput: { hookEventName, [field]: value } }),
  );

// mcp_tool の hook の input の `${...}` の置換は文字列の値で届くが、boolean で届いても読む。
export const flag = (message: string) =>
  z.union([z.boolean(), z.enum(["true", "false"])], { error: message });

export const isTrue = (v: boolean | "true" | "false") =>
  v === true || v === "true";

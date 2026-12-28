import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  NOT_OBJECT,
  strict,
  text,
  turnRequestSchema,
} from "../../../../shared/model/validation";
import { startTurn } from "../../../../shared/store/turn";
import { mySession, parsed, type ToolContext } from "../mcp/args";
import { hookOutput, NOTHING } from "./output";
import { storedPrompt } from "./prompt";
import { isSubagent } from "./subagent";
import { turnContext } from "./turn-text";
import { workspaceOf } from "./workspace";

const schema = strict(
  {
    cwd: z.string({ error: "cwd must be a string" }).optional(),
    agent: text("agent must be a non-empty string").optional(),
    place: text("place must be a non-empty string").optional(),
    session_id: text("session_id must be a non-empty string").optional(),
    // 型を検証しないのは、本文を理由にターンを断らないため。
    prompt: z.unknown().optional(),
  },
  NOT_OBJECT,
);

export async function userPromptSubmit(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { cwd, agent, place, session_id, prompt } = parsed(schema, input);
  const sessionId = mySession(ctx, session_id);
  if (isSubagent(agent, ctx.requestMeta, sessionId)) {
    return NOTHING;
  }
  const ts = ctx.now();
  const req = {
    ...parsed(turnRequestSchema, {
      workspace: workspaceOf(cwd),
      agent,
      place,
      ts,
    }),
    ...storedPrompt(agent, prompt),
  };
  const context = turnContext(await startTurn(ctx.env.DB, sessionId, req, ts));
  return context === undefined
    ? NOTHING
    : hookOutput("UserPromptSubmit", "additionalContext", context);
}

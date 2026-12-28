// Claude Code は、mcp_tool の hook が受けたツールの結果の text を、command の hook の標準出力と同じに読む。
// isError: true の結果は non-blocking error になり、Claude Code の処理は続く。
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ToolContext } from "../mcp/args";
import { toolError } from "../mcp/results";
import { messageDisplay } from "./display";
import { sessionStart } from "./session-start";
import { stop } from "./stop";
import { userPromptSubmit } from "./turn";

type Handler = (ctx: ToolContext, input: unknown) => Promise<CallToolResult>;

const HANDLERS: Record<string, Handler> = {
  session_start: sessionStart,
  user_prompt_submit: userPromptSubmit,
  stop,
  message_display: messageDisplay,
};

export async function callHookTool(
  ctx: ToolContext,
  name: string,
  input: unknown,
): Promise<CallToolResult> {
  const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : undefined;
  if (handler === undefined) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Unknown hook tool: ${name}. The tools are ${Object.keys(HANDLERS).join(", ")}.`,
        },
      ],
    };
  }
  try {
    return await handler(ctx, input);
  } catch (e) {
    return toolError(e);
  }
}

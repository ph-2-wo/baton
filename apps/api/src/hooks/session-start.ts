import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { NOT_OBJECT, strict, text } from "../../../../shared/model/validation";
import { mySession, parsed, type ToolContext } from "../mcp/args";
import { fieldsOf, itemListCall, REPLY_FIELDS } from "../mcp/fields";
import { readTimeline } from "../mcp/timeline";
import { hookOutput, NOTHING } from "./output";

const schema = strict(
  {
    session_id: text("session_id must be a non-empty string").optional(),
    fields: fieldsOf(
      REPLY_FIELDS,
      `fields is required: an array of the names to return, from ${REPLY_FIELDS.join(", ")}`,
    ),
  },
  NOT_OBJECT,
);

export async function sessionStart(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { session_id, fields } = parsed(schema, input);
  const sessionId = mySession(ctx, session_id);
  const timeline = await readTimeline(ctx.env.DB, sessionId, true, fields);
  if (timeline.empty) {
    return NOTHING;
  }
  const context = [
    `The user's replies in this session, oldest first: ${timeline.replies} items.`,
    "A later reply can change an earlier one. This is a record of the past, and some of it has already been carried out.",
    `If this text is cut off, the rest is in ${itemListCall(true, fields)}.`,
    "",
    timeline.text,
  ].join("\n");
  return hookOutput("SessionStart", "additionalContext", context);
}

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Action, UserRequest } from "../../../../shared/model/actions";
import { NOT_OBJECT, strict } from "../../../../shared/model/validation";
import { createScreenText, LANG } from "../../../../shared/screen-text";
import { mySession, parsed, type ToolContext } from "../mcp/args";
import { isReport, itemNumber } from "../mcp/format";
import { indent } from "../mcp/format-parts";
import { readPending } from "../turns";
import { flag, hookOutput, isTrue, NOTHING } from "./output";

const text = createScreenText().getFixedT(LANG);

const schema = strict(
  {
    final: flag('final must be true or false, or the string "true" or "false"'),
    delta: z.string({ error: "delta must be a string" }).optional(),
  },
  NOT_OBJECT,
);

const titleLine = (x: Action | UserRequest, mark = "") =>
  `- **${itemNumber(x.seq)}**${mark} ${indent(x.title)}`;

const requestLine = (q: UserRequest) =>
  titleLine(q, isReport(q) ? text("messageDisplay.reportMark") : "");

export async function messageDisplay(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { final, delta = "" } = parsed(schema, input);
  if (!isTrue(final)) {
    return NOTHING;
  }
  const { actions, requests, page_url } = await readPending(
    ctx.env.DB,
    mySession(ctx),
    false,
    ctx.env.UI_URL,
  );
  if (actions.length === 0 && requests.length === 0) {
    return NOTHING;
  }
  const sep = delta === "" || delta.endsWith("\n") ? "\n" : "\n\n";
  const link =
    page_url === undefined
      ? ""
      : `[${text("messageDisplay.openPage")}](<${page_url}>)\n\n`;
  const list = [
    ...requests.map(requestLine),
    ...actions.map((a) => titleLine(a)),
  ].join("\n");
  return hookOutput(
    "MessageDisplay",
    "displayContent",
    `${delta}${sep}${link}${list}\n`,
  );
}

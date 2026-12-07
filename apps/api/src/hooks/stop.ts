import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { UserRequest } from "../../../../shared/model/actions";
import { NOT_OBJECT, strict, text } from "../../../../shared/model/validation";
import { readInboxAtStop } from "../../../../shared/store/turn";
import { mySession, parsed, type ToolContext } from "../mcp/args";
import { isReport, itemNumber } from "../mcp/format";
import { readPending } from "../turns";
import { flag, isTrue, NOTHING, stopOutput } from "./output";
import { inboxContext } from "./turn-text";

const schema = strict(
  {
    stop_hook_active: flag(
      'stop_hook_active must be true or false, or the string "true" or "false"',
    ),
    agent: text("agent must be a non-empty string").optional(),
    session_id: text("session_id must be a non-empty string").optional(),
  },
  NOT_OBJECT,
);

const NEXT_STEP = [
  "If you think there is nothing more to do on your own, you have not decided your next step yet. Decide what to move forward next, and submit it:",
  "- what needs the user's approval: an action with action_create",
  "- what you ask the user to do outside the conversation: a request with request_create (type work)",
  'Ending the reply without submitting either of these tells the user to close this session. End that way only when that is what you mean. If you answered the user\'s question with "I do not know", there are still ways to find out. If you can only say it with "for now" or "at the moment", it is not finished yet.',
  "Put what you found or finished in this turn into the cards of the action or request you submit, not only into your reply: start from the premise and the issue, and reach the conclusion without leaps, so the user can judge from the cards alone. If that makes the cards too long, also submit those findings as a report with request_create (type report), together with the action or request, not in place of it.",
];

function nudge(reports: UserRequest[], deferrals: number): string {
  const lines = [
    reports.length > 0
      ? `Only reports to confirm (${reports.map((q) => itemNumber(q.seq)).join(", ")}) are pending; there are no pending next actions and no work requested from the user. A report is not a substitute for the next step.`
      : "There are no pending next actions and no work requested from the user.",
    ...NEXT_STEP,
  ];
  if (deferrals > 0) {
    lines.push(
      `Deferrals: ${deferrals}`,
      "If the time has come to take up a deferral, submit it as an action with resumes.",
    );
  }
  return lines.join("\n");
}

export async function stop(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { stop_hook_active, agent, session_id } = parsed(schema, input);
  const sessionId = mySession(ctx, session_id);
  const replies = inboxContext(await readInboxAtStop(ctx.env.DB, sessionId));
  const prompt = isTrue(stop_hook_active)
    ? undefined
    : await nudgeIfNothingPending(ctx, sessionId);
  const parts = [replies, prompt].filter((p) => p !== undefined);
  return parts.length === 0 ? NOTHING : stopOutput(agent, parts.join("\n"));
}

async function nudgeIfNothingPending(
  ctx: ToolContext,
  sessionId: string,
): Promise<string | undefined> {
  const { actions, requests, deferrals } = await readPending(
    ctx.env.DB,
    sessionId,
    false,
    ctx.env.UI_URL,
  );
  if (actions.length > 0 || requests.some((q) => !isReport(q))) {
    return undefined;
  }
  return nudge(requests.filter(isReport), deferrals.length);
}

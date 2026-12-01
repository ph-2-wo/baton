import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { UserRequest } from "../../../../shared/model/actions";
import { NOT_OBJECT, strict, text } from "../../../../shared/model/validation";
import { claimNudge, readInboxAtStop } from "../../../../shared/store/turn";
import { mySession, parsed, type ToolContext } from "../mcp/args";
import { isReport, itemNumber } from "../mcp/format";
import { readPending } from "../turns";
import { flag, NOTHING, stopOutput } from "./output";
import { inboxContext } from "./turn-text";

const schema = strict(
  {
    // 受けるだけで、判定には使わない（hook の定義が送ってくる）。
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
  "- findings, finished work or an answer to a question that went only into the chat: a request with request_create (type report)",
  "- what you decided to do later rather than now: a deferral with deferral_create. A deferral is not shown to the user, so it does not count as submitting.",
  'Ending the reply without submitting anything tells the user to close this session. End without submitting only when that is what you mean. If you answered the user\'s question with "I do not know", there are still ways to find out. If you can only say it with "for now" or "at the moment", it is not finished yet.',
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
  const { agent, session_id } = parsed(schema, input);
  const sessionId = mySession(ctx, session_id);
  const parts: string[] = [];
  const replies = inboxContext(await readInboxAtStop(ctx.env.DB, sessionId));
  if (replies !== undefined) {
    parts.push(replies);
  }
  const { actions, requests, deferrals } = await readPending(
    ctx.env.DB,
    sessionId,
    false,
    ctx.env.UI_URL,
  );
  const nothingToDo = actions.length === 0 && requests.every(isReport);
  // claimNudge は返事が無いときだけ呼ぶ。
  // 返事と一緒の nudge で、turns.nudged_at を埋めないため。
  if (
    nothingToDo &&
    (replies !== undefined ||
      (await claimNudge(ctx.env.DB, sessionId, ctx.now())))
  ) {
    parts.push(nudge(requests.filter(isReport), deferrals.length));
  }
  return parts.length === 0 ? NOTHING : stopOutput(agent, parts.join("\n\n"));
}

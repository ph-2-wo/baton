import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ApiError } from "../../../../shared/http";
import { PENDING_LIMITS } from "../../../../shared/model/limits";
import type { UserDeletedNotice } from "../../../../shared/model/requests";
import type { RegisterResponse } from "../../../../shared/model/responses";
import { itemListCall } from "./fields";
import { itemNumber } from "./format";

export const textResult = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
});

const errorResult = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: "text", text }],
});

export function realignNudge(
  seq: number,
  count: number,
  next?: number,
): string {
  const head = `${itemNumber(seq)} and its earlier versions were sent back ${count} times in a row for the same matter. `;
  const realign =
    "list the user's requests on this matter from the first one to the latest, in the user's own words. Read the latest as a restatement of an earlier one unless it matches none of them, and compare each with where the work stands now.";
  return next === undefined
    ? `${head}Before re-submitting, ${realign}`
    : `${head}First, ${realign} If the work has drifted from them, re-submit ${itemNumber(next)} with replaces.`;
}

function userDeletedLines(notices: UserDeletedNotice[] | undefined): string[] {
  return (notices ?? []).map(
    (n) =>
      `Note: the word "${n.term}" has an explanation the user deleted on the screen (id ${n.id}, deleted at ${n.deleted_at}). The registration is done. Deleted explanations are shown by term_list.`,
  );
}

function warningLines(w: RegisterResponse["warning"]): string[] {
  const lines: string[] = [];
  if (w?.pending !== undefined) {
    lines.push(
      `Warning: ${w.pending} actions are pending. To keep the user's load low, at most ${PENDING_LIMITS.max} actions can be pending in a session.`,
    );
  }
  for (const c of w?.long_cards ?? []) {
    lines.push(
      `Warning: card ${c.key}, part ${c.index + 1} (text) has ${c.length} characters. It holds too much for one card; split the cards by topic.`,
    );
  }
  for (const c of w?.tall_cards ?? []) {
    lines.push(
      `Warning: card ${c.key} is about ${c.screens} screens tall. It holds too much for one card; split the cards by topic.`,
    );
  }
  if (w?.action_cards !== undefined) {
    lines.push(
      `Warning: the action has ${w.action_cards} cards. It holds too much for one action; split it by topic, and register findings and finished work as a request with type report.`,
    );
  }
  return lines;
}

interface Registered {
  response: RegisterResponse;
  resumes?: number | undefined;
  replacesSeq?: number | undefined;
}

export function registeredText({
  response: r,
  resumes,
  replacesSeq,
}: Registered): string {
  const lines = [itemNumber(r.seq)];
  if (r.cards.length > 0) {
    lines.push(
      `Cards: ${r.cards.map((c) => `${c.key}${c.changed ? "*" : ""}`).join(" ")}`,
    );
  }
  lines.push(...warningLines(r.warning), ...userDeletedLines(r.user_deleted));
  if (resumes !== undefined) {
    lines.push(`D${resumes} is recorded as resumed.`);
  }
  if (
    replacesSeq !== undefined &&
    r.sent_back_in_a_row !== undefined &&
    r.sent_back_in_a_row >= 2
  ) {
    lines.push(realignNudge(replacesSeq, r.sent_back_in_a_row, r.seq));
  }
  return `${lines.join("\n")}\n`;
}

const SHOWS_NUMBERS = `${itemListCall(true, [])} shows the numbers.`;

// ApiError の message が何が起きたかを言うので、HOW_TO_FIX には、ツールの呼び方としてどう直すかを書く。
const HOW_TO_FIX: Record<string, string> = {
  invalid_value:
    "Correct the value named above and call the tool again. Nothing was recorded.",
  session_not_found:
    "The server has no record of this session. For the current session, its first turn has not been recorded yet. For another session, check that you gave the full session id.",
  action_not_found: `There is no action with that number in this session. ${SHOWS_NUMBERS}`,
  user_request_not_found: `There is no request with that number in this session. ${SHOWS_NUMBERS}`,
  item_not_found: `There is no action or request with that number in this session. ${SHOWS_NUMBERS}`,
  deferral_not_found: `There is no deferral with that number in this session. ${SHOWS_NUMBERS}`,
  term_not_found:
    "No explanation with that id is in the needed state: edit and delete need an explanation that is not deleted, restore needs a deleted one. term_list shows the ids.",
  already_decided:
    "The item already has a decision, was re-submitted, or was moved to a deferral that is not decided yet. item_get shows its state.",
  replaces_not_pending:
    "Only a pending item, or one the user sent back on the screen, can be re-submitted. item_get shows the state of the item in replaces.",
  resumes_not_pending: `That deferral does not exist or is already decided. ${itemListCall(false, ["revisit_when"])} shows the pending deferrals.`,
  too_many_pending: `Settle or withdraw a pending action with item_settle first, or re-submit one with replaces. At most ${PENDING_LIMITS.max} can be pending.`,
};

export function toolError(e: unknown): CallToolResult {
  if (!(e instanceof ApiError)) {
    throw e;
  }
  const { error, field, message } = e.body;
  const where = field === undefined ? "" : ` (field: ${field})`;
  return errorResult(
    `${error}${where}: ${message}\n${HOW_TO_FIX[error] ?? "Nothing was recorded."}`,
  );
}

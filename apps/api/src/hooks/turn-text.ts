import type { Inbox, TurnResponse } from "../../../../shared/model/responses";
import { DETAIL_FIELDS, itemListCall } from "../mcp/fields";
import { itemNumber } from "../mcp/format";
import { indent } from "../mcp/format-parts";
import { realignNudge } from "../mcp/results";

const COMMENT_PREVIEW = 400;

const preview = (s: string) => {
  const chars = Array.from(s);
  return chars.length > COMMENT_PREVIEW
    ? `${chars.slice(0, COMMENT_PREVIEW).join("")}…`
    : s;
};

const numbers = (seqs: number[]) => seqs.map(itemNumber).join(", ");

const nudgeLines = (seq: number, count = 0) =>
  count >= 2 ? [`  - ${realignNudge(seq, count)}`] : [];

function choiceLines(choices: Inbox["choices"]): string[] {
  if (choices.length === 0) {
    return [];
  }
  const lines = [
    "Choices pressed on the screen (already recorded as decisions):",
  ];
  for (const c of choices) {
    if (c.kind === null) {
      lines.push(
        `- ${itemNumber(c.seq)} ${c.title}: the choice was undone (pending again)`,
      );
      continue;
    }
    const what =
      c.kind === "approved" ? "approved" : `withdrawn, ${c.reason ?? ""}`;
    lines.push(
      `- ${itemNumber(c.seq)} ${c.title}: "${c.label ?? c.choice_key ?? ""}" (${what})`,
      ...nudgeLines(c.seq, c.sent_back_in_a_row),
    );
  }
  lines.push(
    "If approved, go on to on_ok. If sent_back, fix it and re-submit with replaces (the reason in replaces is required but not recorded). For any other withdrawal, go on to on_ng.",
    "Only when a comment on the same action contradicts the pressed choice, overwrite the decision with item_settle.",
  );
  return lines;
}

type RequestDone = Inbox["request_done"][number];

const label = (q: RequestDone) => q.label ?? q.choice_key ?? "";

function sentBackRequestLines(sentBack: RequestDone[]): string[] {
  if (sentBack.length === 0) {
    return [];
  }
  return [
    "Requests where a withdrawing choice was pressed on the screen (already recorded as decisions):",
    ...sentBack.flatMap((q) => [
      `- ${itemNumber(q.seq)} ${q.title}: "${label(q)}" (withdrawn, ${q.reason ?? ""})`,
      ...nudgeLines(q.seq, q.sent_back_in_a_row),
    ]),
    "If sent_back, rewrite it and re-submit with replaces (nothing is recorded on the old one; the reason in replaces is required but not recorded).",
    "For any other withdrawal, consider whether it still needs asking: re-submit with replaces if so, otherwise leave it.",
  ];
}

function requestDoneLines(rows: Inbox["request_done"]): string[] {
  const done = rows.filter((q) => q.done && q.choice_key === null);
  const picked = rows.filter((q) => q.done && q.choice_key !== null);
  const undone = rows.filter((q) => !q.done && q.kind !== "withdrawn");
  const lines: string[] = [];
  if (done.length > 0) {
    lines.push(
      `Requests marked done on the screen (already recorded as completed): ${numbers(done.map((q) => q.seq))}`,
      "If not everything you asked to be sent back has arrived, say what is missing.",
    );
  }
  if (picked.length > 0) {
    lines.push(
      "Requests where a choice was pressed on the screen (already recorded as completed):",
      ...picked.map(
        (q) => `- ${itemNumber(q.seq)} ${q.title}: "${label(q)}" was pressed`,
      ),
    );
  }
  lines.push(
    ...sentBackRequestLines(rows.filter((q) => q.kind === "withdrawn")),
  );
  if (undone.length > 0) {
    lines.push(
      `Requests whose done or pressed choice was undone (not done again): ${numbers(undone.map((q) => q.seq))}`,
    );
  }
  return lines;
}

type InboxComment = Inbox["comments"][number];

function commentWhere(card: InboxComment["card"]): string {
  if (card === null) {
    return " (whole item)";
  }
  return ` card ${card.key}${card.label ? ` (${card.label})` : ""}`;
}

const STATE = { new: "", edited: " (edited)", deleted: " (deleted)" };

const commentLine = (m: InboxComment) =>
  `- ${itemNumber(m.seq)} ${m.title}${commentWhere(m.card)}${STATE[m.state]}: ${indent(preview(m.text))}`;

const DELETED_NOTE = "A (deleted) comment was taken back; do not act on it.";
const READ_FULL =
  "Read the full text and the comments around it with item_get (N<seq>).";

function commentLines(
  comments: InboxComment[],
  heading: string,
  notes: string[],
): string[] {
  if (comments.length === 0) {
    return [];
  }
  return [
    heading,
    ...comments.map(commentLine),
    ...notes,
    ...(comments.some((m) => m.state === "deleted") ? [DELETED_NOTE] : []),
    READ_FULL,
  ];
}

export function inboxContext(inbox: Inbox): string | undefined {
  const lines = inboxLines(inbox);
  return lines.length === 0 ? undefined : lines.join("\n");
}

function inboxLines(inbox: Inbox): string[] {
  return [
    ...choiceLines(inbox.choices),
    ...requestDoneLines(inbox.request_done),
    ...commentLines(inbox.comments, "Comments on the screen:", [
      "Treat a comment on an action whose choice is not pressed the same as a reply in chat.",
    ]),
    ...commentLines(inbox.request_comments, "Comments on requests:", [
      "Treat a comment on a request the same as a reply in chat. Use what was sent back, and when everything you asked for is in, record it with item_settle (outcome completed).",
      "A comment alone does not complete a request.",
    ]),
  ];
}

const PENDING_ACTIONS_NOTE =
  'If the user\'s reply approves, carry out only the approved numbers, and when the reply came in chat, record it with item_settle (outcome approved). A reply that names numbers to leave out withdraws those numbers and does not approve the rest (item_settle, outcome withdrawn). A reply that accepts the proposal as it is ("looks good" and the like) approves everything submitted, even without numbers. Do not act on a question, a point or an objection: answer a question first after re-reading the source the answer rests on; for a point or an objection, fix the plan and re-submit with replaces.';

function pendingLines(r: TurnResponse): string[] {
  const reports = r.pending_report_seqs;
  const work = r.pending_request_seqs.filter((s) => !reports.includes(s));
  const stale = [...r.stale_seqs, ...r.stale_request_seqs];
  const lines: string[] = [];
  if (r.pending_seqs.length > 0) {
    lines.push(
      `Pending next actions: ${numbers(r.pending_seqs)}`,
      PENDING_ACTIONS_NOTE,
    );
  }
  if (work.length > 0) {
    lines.push(
      `Work requested from the user (not done): ${numbers(work)}`,
      "When the user says it is done, record it with item_settle (outcome completed). If it no longer needs asking, item_settle with outcome withdrawn.",
    );
  }
  if (reports.length > 0) {
    lines.push(
      `Reports for the user to confirm (not done): ${numbers(reports)}`,
      "When the user says they have read and checked it, record it with item_settle (outcome completed). If it no longer needs showing, item_settle with outcome withdrawn.",
    );
  }
  if (r.pending_deferral_seqs.length > 0) {
    lines.push(
      `Deferrals: ${r.pending_deferral_seqs.length}`,
      `When the time comes to take up a deferral, read it with ${itemListCall(false, ["revisit_when"])} and register it with action_create with resumes (the D number without the D).`,
    );
  }
  if (stale.length > 0) {
    lines.push(
      `Not settled for ${r.stale_turns} or more turns since registration: ${numbers(stale)}`,
      "Consider whether each is still needed: withdraw it with item_settle if not, or re-submit it with replaces to change it.",
    );
  }
  return lines;
}

export function turnContext(r: TurnResponse): string | undefined {
  const inbox = inboxLines(r.inbox);
  const nothingPending =
    r.pending_seqs.length === 0 &&
    r.pending_request_seqs.length === 0 &&
    r.pending_deferral_seqs.length === 0;
  if (nothingPending && inbox.length === 0) {
    return undefined;
  }
  return [
    ...inbox,
    ...pendingLines(r),
    `Read the contents with ${itemListCall(false, DETAIL_FIELDS)}.`,
  ].join("\n");
}

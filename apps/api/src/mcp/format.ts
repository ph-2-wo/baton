import type {
  Action,
  ActionDetail,
  Deferral,
  UserRequest,
  UserRequestDetail,
} from "../../../../shared/model/actions";
import type { Term } from "../../../../shared/model/requests";
import type { ExampleItem } from "../../../../shared/store/examples";
import type {
  ItemsResponse,
  PendingResponse,
} from "../../../../shared/model/responses";

import type { TermLookup } from "./term-match";
import {
  cardLines,
  choiceLines,
  commentLine,
  decisionLine,
  indent,
  type AnyDecision,
} from "./format-parts";

export const itemNumber = (seq: number) => `N${seq}`;

export const isReport = (q: UserRequest) => q.type === "report";

const replacesLine = (seq: number | null) =>
  seq === null ? [] : [`  - re-submission of ${itemNumber(seq)}`];

function formatAction(a: Action): string {
  const lines = [
    `- **${itemNumber(a.seq)}** ${indent(a.title)}`,
    "  - kind: action",
  ];
  if (a.question) {
    lines.push(`  - question: ${indent(a.question)}`);
  }
  lines.push(
    `  - forecast: ok ${a.ok_forecast}, need ${a.need_forecast}`,
    ...choiceLines(a.choices),
    ...cardLines(a.cards),
    ...replacesLine(a.replaces_seq),
    `  - on ok: ${indent(a.on_ok)}`,
    `  - on ng: ${indent(a.on_ng)}`,
  );
  return lines.join("\n");
}

const requestKindLine = (q: UserRequest) =>
  `  - kind: request (${isReport(q) ? "report" : "work"})`;

function formatRequest(q: UserRequest): string {
  const lines = [
    `- **${itemNumber(q.seq)}** ${indent(q.title)}`,
    requestKindLine(q),
  ];
  if (q.question) {
    lines.push(`  - question: ${indent(q.question)}`);
  }
  lines.push(
    ...replacesLine(q.replaces_seq),
    ...cardLines(q.cards),
    ...choiceLines(q.choices),
  );
  return lines.join("\n");
}

function formatDeferral(f: Deferral): string {
  const lines = [
    `- **D${f.seq}** ${indent(f.title)}`,
    `  - revisit when: ${indent(f.revisit_when)}`,
  ];
  if (f.from_action_seq !== null) {
    const from = itemNumber(f.from_action_seq);
    lines.push(`  - moved from ${from} (read it with item_get ${from})`);
  }
  return lines.join("\n");
}

const section = (heading: string, rows: string[]) =>
  rows.length > 0 ? [`${heading}\n${rows.join("\n")}`] : [];

export function formatPending(p: PendingResponse): string {
  const parts = [
    ...section(
      "Requests to the user: work (not done)",
      p.requests.filter((q) => !isReport(q)).map(formatRequest),
    ),
    ...section(
      "Requests to the user: reports to confirm (not done)",
      p.requests.filter(isReport).map(formatRequest),
    ),
    ...section("Actions (pending)", p.actions.map(formatAction)),
    ...section("Deferrals (not decided)", p.deferrals.map(formatDeferral)),
  ];
  return parts.length > 0
    ? `${parts.join("\n\n")}\n`
    : "There are no pending actions, requests or deferrals.\n";
}

type Item = ItemsResponse["items"][number];

const decisionLines = (
  x: ActionDetail | UserRequestDetail,
  nullText: string,
  withTime: boolean,
) =>
  (x.decisions as AnyDecision[]).map((d) =>
    decisionLine(d, x.choices, nullText, withTime),
  );

const commentLines = (x: ActionDetail | UserRequestDetail, withTime: boolean) =>
  x.comments.map((m) => commentLine(m, x.cards, withTime));

const replacedByLine = (seq: number | null) =>
  seq === null ? [] : [`  - re-submitted as ${itemNumber(seq)}`];

function formatRequestDetail(x: UserRequestDetail): string {
  const lines = [
    formatRequest(x),
    ...replacedByLine(x.replaced_by),
    ...decisionLines(x, "undo of done", false),
  ];
  const last = x.decisions.at(-1);
  if (
    last?.actor === "user" &&
    last.kind === "withdrawn" &&
    x.replaced_by === null
  ) {
    lines.push(
      `  - the user pressed a withdrawn choice on the screen. To fix it, re-submit with request_create and replaces: {"seq": ${x.seq}, "reason": "sent_back"}`,
    );
  }
  return [...lines, ...commentLines(x, false)].join("\n");
}

function formatActionDetail(x: ActionDetail): string {
  return [
    formatAction(x),
    ...replacedByLine(x.replaced_by),
    ...decisionLines(x, "choice undone", false),
    ...commentLines(x, false),
  ].join("\n");
}

function formatItemDetail(x: Item): string {
  return x.item_kind === "request"
    ? formatRequestDetail(x)
    : formatActionDetail(x);
}

export function formatItems(seq: number, r: ItemsResponse): string {
  const head =
    r.items.length > 1
      ? `${itemNumber(seq)} is both an action and a request (in order of registration)\n`
      : "";
  return `${head}${r.items.map(formatItemDetail).join("\n")}\n`;
}

function formatHistoryItem(x: Item): string {
  const when = `(registered ${x.created_at}, turn ${x.created_turn})`;
  const lines = [
    `- **${itemNumber(x.seq)}** ${indent(x.title)} ${when}`,
    x.item_kind === "request" ? requestKindLine(x) : "  - kind: action",
  ];
  if (x.question) {
    lines.push(`  - question: ${indent(x.question)}`);
  }
  lines.push(
    ...replacesLine(x.replaces_seq),
    ...replacedByLine(x.replaced_by),
    ...choiceLines(x.choices),
  );
  const nullText = x.item_kind === "request" ? "undo of done" : "choice undone";
  lines.push(
    ...(x.decisions.length === 0
      ? ["  - decision: none yet"]
      : decisionLines(x, nullText, true)),
    ...commentLines(x, true),
  );
  return lines.join("\n");
}

export function formatAll(r: ItemsResponse, deferrals: Deferral[]): string {
  const parts = [
    ...section(
      "Actions and requests (including settled ones)",
      r.items.map(formatHistoryItem),
    ),
    ...section(
      "Deferrals (not decided; settled ones are not available)",
      deferrals.map(formatDeferral),
    ),
  ];
  return parts.length > 0
    ? `${parts.join("\n\n")}\n`
    : "There are no actions, requests or deferrals.\n";
}

// formatAction と formatRequest を使わないのは、両方が出す seq を item_get に渡すと、呼んだセッションの別の items の行を読むため。
function formatExample(x: ExampleItem): string {
  const lines = [
    "<example>",
    `- title: ${indent(x.title)}`,
    x.item_kind === "request" ? requestKindLine(x) : "  - kind: action",
  ];
  if (x.question) {
    lines.push(`  - question: ${indent(x.question)}`);
  }
  if (x.item_kind === "action") {
    lines.push(`  - forecast: ok ${x.ok_forecast}, need ${x.need_forecast}`);
  }
  lines.push(
    ...choiceLines(x.choices),
    ...cardLines(
      x.cards.map((c) => ({ ...c, changed: false })),
      true,
    ),
  );
  if (x.item_kind === "action") {
    lines.push(
      `  - on ok: ${indent(x.on_ok)}`,
      `  - on ng: ${indent(x.on_ng)}`,
    );
  }
  lines.push("</example>");
  return lines.join("\n");
}

export function formatExamples(examples: ExampleItem[]): string {
  return examples.length > 0
    ? `${examples.map(formatExample).join("\n")}\n`
    : "No example of this kind is registered yet.\n";
}

const omittedLine = (n: number, what: string) =>
  `(Not shown: ${n} more (${what}), matched because they contain this word or are contained in it. Look up a longer word to narrow them.)`;

export function formatTermLookups(lookups: TermLookup[]): string {
  const lines: string[] = [];
  for (const l of lookups) {
    lines.push(`## ${l.word}`);
    const { terms, deleted_by_user: deleted } = l;
    if (terms.length === 0 && deleted.length === 0) {
      lines.push("No explanation matches this word.");
      continue;
    }
    const byTerm = new Map<string, Term[]>();
    for (const t of terms) {
      byTerm.set(t.term, [...(byTerm.get(t.term) ?? []), t]);
    }
    for (const [term, bodies] of byTerm) {
      lines.push(`- **${term}**`);
      for (const t of bodies) {
        lines.push(`  - id ${t.id} (${t.workspace}): ${indent(t.body)}`);
      }
    }
    if (l.omitted > 0) {
      lines.push(omittedLine(l.omitted, "explanations"));
    }
    if (deleted.length > 0) {
      lines.push("Explanations the user deleted on the screen:");
      for (const t of deleted) {
        lines.push(
          `- **${t.term}** id ${t.id} (${t.workspace}, deleted at ${t.deleted_at}): ${indent(t.body)}`,
        );
      }
      if (l.deleted_omitted > 0) {
        lines.push(omittedLine(l.deleted_omitted, "deleted explanations"));
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

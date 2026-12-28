import type {
  Action,
  ActionDetail,
  UserRequest,
  UserRequestDetail,
} from "../../../../shared/model/actions";
import type { Term } from "../../../../shared/model/requests";
import type { ExampleItem } from "../../../../shared/store/examples";
import type { ItemsResponse } from "../../../../shared/model/responses";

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

export const requestKind = (q: UserRequest) =>
  `request (${isReport(q) ? "report" : "work"})`;

function formatRequest(q: UserRequest): string {
  const lines = [
    `- **${itemNumber(q.seq)}** ${indent(q.title)}`,
    `  - kind: ${requestKind(q)}`,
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

type Item = ItemsResponse["items"][number];

const decisionLines = (x: ActionDetail | UserRequestDetail, nullText: string) =>
  (x.decisions as AnyDecision[]).map((d) =>
    decisionLine(d, x.choices, nullText),
  );

const commentLines = (x: ActionDetail | UserRequestDetail) =>
  x.comments.map((m) => commentLine(m, x.cards));

const replacedByLine = (seq: number | null) =>
  seq === null ? [] : [`  - re-submitted as ${itemNumber(seq)}`];

function formatRequestDetail(x: UserRequestDetail): string {
  const lines = [
    formatRequest(x),
    ...replacedByLine(x.replaced_by),
    ...decisionLines(x, "undo of done"),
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
  return [...lines, ...commentLines(x)].join("\n");
}

function formatActionDetail(x: ActionDetail): string {
  return [
    formatAction(x),
    ...replacedByLine(x.replaced_by),
    ...decisionLines(x, "choice undone"),
    ...commentLines(x),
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

// formatAction と formatRequest を使わないのは、両方が出す seq を item_get に渡すと、呼んだセッションの別の items の行を読むため。
function formatExample(x: ExampleItem): string {
  const lines = [
    "<example>",
    `- title: ${indent(x.title)}`,
    x.item_kind === "request"
      ? `  - kind: ${requestKind(x)}`
      : "  - kind: action",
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

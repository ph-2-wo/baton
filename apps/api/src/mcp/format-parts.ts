import type {
  CardSummary,
  Choice,
  Comment,
  DecisionRow,
  RequestChoice,
  RequestDecisionRow,
} from "../../../../shared/model/actions";
import type { CardContent, Part } from "../../../../shared/model/card";

// 改行の前の空白2つで Markdown の hard line break にし、後の空白2つで次の行を箇条書きの項の続きにする。
export const indent = (s: string) => s.replaceAll("\n", "  \n  ");

function partText(p: Part, captionsOnly: boolean): string {
  switch (p.part) {
    case "diff":
      return `${p.file}\n${p.diff}`;
    case "image":
      return p.images
        .map(
          (im) =>
            `image${captionsOnly ? "" : ` ${im.image_id ?? im.source_url}`}${im.caption ? `: ${im.caption}` : ""}`,
        )
        .join("\n");
    case "quantity": {
      const unit = p.unit ?? "";
      const items = p.items.map(
        (i) => `${i.label} ${i.value}${unit}${i.tone ? ` (${i.tone})` : ""}`,
      );
      const marks = (p.marks ?? []).map(
        (m) => `reference ${m.label} ${m.value}${unit}`,
      );
      return [...items, ...marks].join("\n");
    }
    case "map":
      return p.mode === "place"
        ? `map ${p.q}`
        : `map ${p.origin} -> ${p.destination}${p.travelmode ? ` (${p.travelmode})` : ""}`;
    case "text":
    case "mermaid":
      return p.body;
  }
}

function cardText(c: CardSummary, captionsOnly: boolean): string {
  const content: CardContent | undefined = c.content;
  if (content === undefined || content.parts.length === 0) {
    return c.label ?? "";
  }
  const body = content.parts.map((p) => partText(p, captionsOnly)).join("\n\n");
  return content.title === undefined ? body : `${content.title}\n${body}`;
}

function cardHead(c: CardSummary): string {
  const kinds = c.parts.join(", ");
  return `card ${c.key}${c.changed ? "*" : ""}${kinds ? ` (${kinds})` : ""}`;
}

export const cardLines = (cards: CardSummary[], captionsOnly = false) =>
  cards.map((c) => `  - ${cardHead(c)}: ${indent(cardText(c, captionsOnly))}`);

function choiceText(c: Choice | RequestChoice): string {
  const base =
    c.kind === "withdrawn" ? `${c.label} (withdrawn, ${c.reason})` : c.label;
  return c.recommended ? `${base} (recommended)` : base;
}

export const choiceLines = (choices: (Choice | RequestChoice)[]) =>
  choices.length > 0
    ? [`  - choices: ${choices.map(choiceText).join(" / ")}`]
    : [];

export type AnyDecision = DecisionRow | RequestDecisionRow;

export function decisionLine(
  d: AnyDecision,
  choices: (Choice | RequestChoice)[],
  nullText: string,
  withTime: boolean,
): string {
  const who = d.actor === "user" ? "screen" : "agent";
  const label = d.choice_key
    ? `"${choices.find((c) => c.key === d.choice_key)?.label ?? d.choice_key}" `
    : "";
  const what =
    d.kind === null
      ? nullText
      : `${label}${d.kind}${d.reason ? `, ${d.reason}` : ""}`;
  const when = withTime ? `${d.decided_at} ` : "";
  const note = d.note ? `: ${indent(d.note)}` : "";
  return `  - decision: ${who} ${what} (${when}turn ${d.decided_turn})${note}`;
}

export function commentLine(
  m: Comment,
  cards: CardSummary[],
  withTime: boolean,
): string {
  const where =
    m.card_id === null
      ? "whole"
      : `card ${cards.find((c) => c.card_id === m.card_id)?.key ?? m.card_id}`;
  const when = withTime ? `, ${m.created_at}` : "";
  const editedAt = withTime ? ` ${m.updated_at}` : "";
  const edited = m.updated_at ? `, edited${editedAt}` : "";
  return `  - comment (${where}${when}${edited}): ${indent(m.text)}`;
}

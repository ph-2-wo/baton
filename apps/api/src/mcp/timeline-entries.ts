import type { Comment, DeferralDetail } from "../../../../shared/model/actions";
import type { ItemsResponse } from "../../../../shared/model/responses";
import { notNull } from "../../../../shared/store/read-rows";
import type { TurnPrompt } from "../../../../shared/store/read-turns";
import { DETAIL_FIELDS, type DetailField, type ListField } from "./fields";
import { itemNumber, requestKind } from "./format";
import {
  cardLines,
  choiceLabel,
  choiceLines,
  commentWhere,
  indent,
  type AnyDecision,
} from "./format-parts";

type Item = ItemsResponse["items"][number];
type Details = Partial<Record<DetailField, string[]>>;
type Fields = ReadonlySet<ListField>;

export interface Entry {
  type: "registration" | "reply";
  at: string;
  head: string;
  body: string[];
}

export const minute = (at: string) => `${at.slice(0, 16)}Z`;

const block = (s: string) =>
  s.split("\n").map((line) => (line === "" ? "" : `  ${line}`));

const detailLine = (name: DetailField, value: string | null) =>
  value === null || value === "" ? [] : [`  - ${name}: ${indent(value)}`];

const selectedLines = (details: Details, fields: Fields) =>
  DETAIL_FIELDS.flatMap((f) => (fields.has(f) ? (details[f] ?? []) : []));

const state = (settled: boolean) => (settled ? "settled" : "pending");

const linked = (relation: string, seq: number | null) =>
  seq === null ? [] : [`${relation} ${itemNumber(seq)}`];

const itemDetails = (x: Item): Details => ({
  question: detailLine("question", x.question),
  choices: choiceLines(x.choices),
  cards: cardLines(x.cards),
  ...(x.item_kind === "action"
    ? {
        ok_forecast: detailLine("ok_forecast", x.ok_forecast),
        need_forecast: detailLine("need_forecast", x.need_forecast),
        on_ok: detailLine("on_ok", x.on_ok),
        on_ng: detailLine("on_ng", x.on_ng),
      }
    : {}),
});

function itemRegistration(x: Item, fields: Fields): Entry {
  const last = x.decisions.at(-1);
  const notes = [
    x.item_kind === "action" ? "action" : requestKind(x),
    state(last !== undefined && last.kind !== null),
    `turn ${x.created_turn}`,
    ...linked("re-submission of", x.replaces_seq),
    ...linked("re-submitted as", x.replaced_by),
  ];
  return {
    type: "registration",
    at: x.created_at,
    head: `${itemNumber(x.seq)} registered (${notes.join(", ")})`,
    body: [...block(x.title), ...selectedLines(itemDetails(x), fields)],
  };
}

// kind が null の行は、それより前の行を取り消す。
// actor が user の行は、それより前の actor が user の行を置き換える。
function standingDecisions(x: Item): AnyDecision[] {
  const rows: AnyDecision[] = x.decisions;
  const kept = rows.slice(rows.findLastIndex((d) => d.kind === null) + 1);
  const lastPressed = kept.findLastIndex((d) => d.actor === "user");
  return kept.filter((d, i) => d.actor === "agent" || i === lastPressed);
}

const reasoned = (kind: string | null, reason: string | null) =>
  [kind, reason].filter((s) => s !== null).join(", ");

const noteLines = (note: string | null) =>
  note === null || note === "" ? [] : block(`note: ${note}`);

function itemDecision(x: Item, d: AnyDecision): Entry {
  const by =
    d.actor === "user" ? "pressed on the screen" : "recorded by the agent";
  const what = reasoned(d.kind, d.reason);
  const pressed =
    d.choice_key === null
      ? what
      : `${choiceLabel(x.choices, d.choice_key)} (${what})`;
  return {
    type: "reply",
    at: d.decided_at,
    head: `${itemNumber(x.seq)} ${by} (turn ${d.decided_turn})`,
    body: [...block(pressed), ...noteLines(d.note)],
  };
}

function itemComment(x: Item, m: Comment): Entry {
  const edited =
    m.updated_at === null ? "" : `, edited ${minute(m.updated_at)}`;
  return {
    type: "reply",
    at: m.created_at,
    head: `${itemNumber(x.seq)} comment (${commentWhere(m, x.cards)}${edited})`,
    body: block(m.text),
  };
}

export function itemEntries(x: Item, fields: Fields): Entry[] {
  const decisions = fields.has("decisions") ? standingDecisions(x) : [];
  // x.comments には、出し直しで引き継いだカードに前の案で付いたコメントも入る。
  const comments = fields.has("comments")
    ? x.comments.filter((m) => m.seq === x.seq)
    : [];
  return [
    itemRegistration(x, fields),
    ...decisions.map((d) => itemDecision(x, d)),
    ...comments.map((m) => itemComment(x, m)),
  ];
}

function deferralDecision(
  seq: number,
  d: NonNullable<DeferralDetail["decision"]>,
): Entry {
  const what =
    d.resumed_seq === null
      ? reasoned(d.kind, d.reason)
      : `${d.kind} as ${itemNumber(d.resumed_seq)}`;
  return {
    type: "reply",
    at: d.decided_at,
    head: `D${seq} recorded by the agent (turn ${d.decided_turn})`,
    body: [...block(what), ...noteLines(d.note)],
  };
}

export function deferralEntries(f: DeferralDetail, fields: Fields): Entry[] {
  const notes = [
    "deferral",
    state(f.decision !== null),
    `turn ${f.created_turn}`,
    ...linked("moved from", f.from_action_seq),
  ];
  const details = { revisit_when: detailLine("revisit_when", f.revisit_when) };
  return [
    {
      type: "registration",
      at: f.created_at,
      head: `D${f.seq} registered (${notes.join(", ")})`,
      body: [...block(f.title), ...selectedLines(details, fields)],
    },
    ...(f.decision !== null && fields.has("decisions")
      ? [deferralDecision(f.seq, f.decision)]
      : []),
  ];
}

export const messageEntries = (t: TurnPrompt): Entry[] =>
  t.prompt === null
    ? []
    : [
        {
          type: "reply",
          at: notNull(t.started_at, "started_at"),
          head: `message (turn ${t.turn})`,
          body: block(t.prompt),
        },
      ];

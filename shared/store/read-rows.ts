import type {
  CardSummary,
  Choice,
  Comment,
  RequestChoice,
} from "../model/actions";
import { cardContent, cardLabel } from "../model/card";
import type { cards, itemCards, itemChoices, items } from "./schema";

// kind はアクションなら approved・withdrawn、依頼なら completed・withdrawn。
// reason は、kind が withdrawn のときだけ NULL でない。
// CHECK 制約は、shared/store/schema-items.ts の item_choices_kind・item_choices_withdrawn。
export type ChoiceRow = Pick<typeof items.$inferSelect, "seq"> &
  Pick<
    typeof itemChoices.$inferSelect,
    "key" | "label" | "kind" | "reason" | "recommended"
  >;
// changed は SELECT が作る列で、replaces_id の行の item_cards に同じ card_id が無ければ 1、あれば 0。
export type CardRow = Pick<typeof items.$inferSelect, "seq"> &
  Pick<typeof itemCards.$inferSelect, "key" | "card_id"> &
  Pick<typeof cards.$inferSelect, "body"> & { changed: number };
export type CommentRow = Comment & { for_seq: number };

export function toChoice(r: ChoiceRow): Choice {
  const base = {
    key: r.key,
    label: r.label,
    recommended: r.recommended === 1,
  };
  if (r.kind === "approved" && r.reason === null) {
    return { ...base, kind: "approved", reason: null };
  }
  if (r.kind === "withdrawn" && r.reason !== null) {
    return { ...base, kind: "withdrawn", reason: r.reason };
  }
  throw new Error("expected an action choice");
}

export function toCard(r: CardRow, withBody: boolean): CardSummary {
  const content = cardContent(r.body);
  const label = cardLabel(content);
  return {
    key: r.key,
    card_id: r.card_id,
    parts: content.parts.map((p) => p.part),
    ...(label === undefined ? {} : { label }),
    changed: r.changed === 1,
    ...(withBody ? { content } : {}),
  };
}

export function groupBy<T extends { seq: number }>(
  rows: T[],
): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const r of rows) {
    const list = out.get(r.seq) ?? [];
    list.push(r);
    out.set(r.seq, list);
  }
  return out;
}

export function groupComments(
  rows: readonly CommentRow[],
): Map<number, Comment[]> {
  const out = new Map<number, Comment[]>();
  for (const { for_seq, ...c } of rows) {
    const list = out.get(for_seq) ?? [];
    list.push(c);
    out.set(for_seq, list);
  }
  return out;
}

// 返す Map のキーは出し直された items の行の seq で、値はそれを出し直した行の seq。
export const replacedBySeq = (
  rows: { replaces_seq: number; seq: number }[],
): Map<number, number> => new Map(rows.map((r) => [r.replaces_seq, r.seq]));

export function toRequestChoice(r: ChoiceRow): RequestChoice {
  const base = {
    key: r.key,
    label: r.label,
    recommended: r.recommended === 1,
  };
  if (r.kind === "completed" && r.reason === null) {
    return { ...base, kind: "completed", reason: null };
  }
  if (r.kind === "withdrawn" && r.reason !== null) {
    return { ...base, kind: "withdrawn", reason: r.reason };
  }
  throw new Error("expected a request choice");
}

export function oneOfValues<const T extends string>(
  value: string,
  values: readonly T[],
): T {
  const found = values.find((v) => v === value);
  if (found === undefined) {
    throw new Error(`unexpected value: ${value}`);
  }
  return found;
}

export function notNull<T>(value: T | null, column: string): T {
  if (value === null) {
    throw new Error(`expected ${column} to be not null`);
  }
  return value;
}

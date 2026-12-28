import { z } from "zod";

// DETAIL_FIELDS の名前は、action_create・request_create・deferral_create の入力の名前と同じにする。
export const DETAIL_FIELDS = [
  "question",
  "choices",
  "cards",
  "ok_forecast",
  "need_forecast",
  "on_ok",
  "on_ng",
  "revisit_when",
] as const;
export type DetailField = (typeof DETAIL_FIELDS)[number];

export const REPLY_FIELDS = ["decisions", "comments", "messages"] as const;

export const LIST_FIELDS = [...DETAIL_FIELDS, ...REPLY_FIELDS] as const;
export type ListField = (typeof LIST_FIELDS)[number];

export const fieldsOf = <const T extends readonly ListField[]>(
  names: T,
  message: string,
) => z.array(z.enum(names, { error: message }), { error: message });

export const itemListCall = (
  includeDecided: boolean,
  fields: readonly ListField[],
) =>
  `item_list (include_decided: ${includeDecided}, fields: [${fields.map((f) => JSON.stringify(f)).join(", ")}])`;

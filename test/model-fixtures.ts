import { parseRegisterRequest } from "../shared/model/parse";

export const base = {
  title: "t",
  choices: [
    { key: "ok", label: "ok", kind: "approved" },
    { key: "no", label: "やらない", kind: "withdrawn", reason: "rejected" },
  ],
  cards: [{ key: "why", parts: [{ part: "text", body: "理由" }] }],
  ok_forecast: "mid",
  need_forecast: "low",
  on_ok: "a",
  on_ng: "b",
};

const baseChoices = [
  {
    key: "ok",
    label: "ok",
    kind: "approved",
    reason: null,
    recommended: false,
  },
  {
    key: "no",
    label: "やらない",
    kind: "withdrawn",
    reason: "rejected",
    recommended: false,
  },
];

export const parsedBase = { ...base, choices: baseChoices };

export const field = (r: { ok: boolean; field?: string }) =>
  r.ok ? "ok" : r.field;

export const ID = "0123456789abcdef0123456789abcdef";
export const ID2 = "fedcba9876543210fedcba9876543210";

export const withCards = (cards: unknown) =>
  parseRegisterRequest({ ...base, cards });

export function text(key: string) {
  return { key, part: "text", body: "b" };
}

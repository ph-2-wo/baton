import { EXAMPLE_IMAGE_ID } from "../apps/api/src/mcp/examples";

export interface Case {
  tool: string;
  name: string;
  input: unknown;
  valid: boolean;
}

export const chars = (n: number) => "a".repeat(n);

export const valid = (tool: string, name: string, input: unknown): Case => ({
  tool,
  name,
  input,
  valid: true,
});
export const invalid = (tool: string, name: string, input: unknown): Case => ({
  tool,
  name,
  input,
  valid: false,
});

// アップロードしていない画像の id は、apps/api/src/images.ts が invalid_value で断る。
// そのため validatorAccepts が、UPLOADED_IMAGE をアップロードした画像の id に置き換える。
export const UPLOADED_IMAGE = EXAMPLE_IMAGE_ID;

export const textCard = (key: string, body = "b") => ({
  key,
  parts: [{ part: "text", body }],
});
export const cardsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => textCard(`c${i}`));

export const OK = { key: "ok", label: "ok", kind: "approved" };
export const FIX = {
  key: "fix",
  label: "fix",
  kind: "withdrawn",
  reason: "sent_back",
};
export const choicesOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    key: `k${i}`,
    label: `l${i}`,
    kind: "approved",
  }));

export const ACTION = {
  title: "t",
  cards: [textCard("a")],
  ok_forecast: "high",
  need_forecast: "low",
  on_ok: "x",
  on_ng: "y",
  choices: [OK, FIX],
};
export const action = (patch: Record<string, unknown>) => ({
  ...ACTION,
  ...patch,
});
export const oneCard = (card: Record<string, unknown>) =>
  action({ cards: [card] });
// PART_OF で入力から部品を引けるようにするのは、mcp-schema-cases.ts の requestPartCases が同じ部品を依頼の入力にも使うため。
export const PART_OF = new WeakMap<object, Record<string, unknown>>();
export const onePart = (part: Record<string, unknown>) => {
  const input = oneCard({ key: "a", parts: [part] });
  PART_OF.set(input, part);
  return input;
};

export const REQUEST = { title: "t" };
export const request = (patch: Record<string, unknown>) => ({
  ...REQUEST,
  ...patch,
});

export const AC = "action_create";
export const RC = "request_create";

export const url = (n: number) =>
  `https://example.com/${chars(n - "https://example.com/".length)}`;

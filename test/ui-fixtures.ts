import { expect } from "vitest";
import { S, setup, text } from "./helpers";

interface Data {
  actions: {
    seq: number;
    replaces_seq: number | null;
    current: { choice_key: string | null; actor: string } | null;
    editable: boolean;
    cards: {
      key: string;
      card_id: number;
      label?: string;
      changed: boolean;
      content?: unknown;
    }[];
    chain_comments: { seq: number; text: string }[];
    chain: number[];
    seen_through: number | null;
    compared_with: number | null;
    changed_since_seen: number[];
    older_cards: number[];
    removed_cards: {
      key: string;
      label?: string;
      removed_in: number;
      after: string | null;
    }[];
  }[];
  requests: {
    seq: number;
    question: string | null;
    current: { kind: string | null } | null;
    cards: { key: string; card_id: number; content?: unknown }[];
    chain_comments: { comment_id: number; seq: number; text: string }[];
    chain: number[];
    seen_through: number | null;
    compared_with: number | null;
    changed_since_seen: number[];
    older_cards: number[];
    removed_cards: {
      key: string;
      label?: string;
      removed_in: number;
      after: string | null;
    }[];
  }[];
  sessions: unknown[];
}

export async function data(t: ReturnType<typeof setup>, scope = "") {
  const r = await t.ui("GET", `/sessions/${S}/data${scope}`);
  expect(r.status).toBe(200);
  return r.body as unknown as Data;
}

export async function seeded() {
  const t = setup();
  await t.turn();
  await t.register("差分を見る", {
    question: "この形でよいか？",
    cards: [
      text("why", "理由は **これ**\n<b>生</b>", "なぜ"),
      {
        key: "api",
        part: "diff",
        file: "src/<x>.ts",
        diff: " ctx\n-old\n+new\n",
      },
      {
        key: "flow",
        part: "mermaid",
        title: "流れ",
        body: "flowchart LR\n A --> B",
      },
    ],
    choices: [
      { key: "go", label: "進める", kind: "approved", recommended: true },
      { key: "back", label: "直す", kind: "withdrawn", reason: "sent_back" },
    ],
  });
  return t;
}

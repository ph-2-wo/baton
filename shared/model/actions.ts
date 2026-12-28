// apps/ui/client のバンドルからも読むので、zod を読まない。
import type { CardContent } from "./card";
import type { CardPart, Level, Reason } from "./limits";

export type Choice =
  | {
      key: string;
      label: string;
      kind: "approved";
      reason: null;
      recommended: boolean;
    }
  | {
      key: string;
      label: string;
      kind: "withdrawn";
      reason: Reason;
      recommended: boolean;
    };

// shared/store/schema-decisions.ts の CHECK 制約 item_decisions_kind に、同じ値を書いてある。
// なので、一緒に変える。
export const ACTION_DECISION_KINDS = [
  "approved",
  "partially_approved",
  "withdrawn",
  "deferred",
] as const;
type DecisionKind = (typeof ACTION_DECISION_KINDS)[number];
export const REQUEST_DECISION_KINDS = ["completed", "withdrawn"] as const;

export interface DecisionRow {
  idx: number;
  actor: "user" | "agent";
  choice_key: string | null;
  kind: DecisionKind | null;
  reason: Reason | null;
  note: string | null;
  decided_at: string;
  decided_turn: number;
}

export interface RequestDecisionRow {
  idx: number;
  actor: "user" | "agent";
  choice_key: string | null;
  kind: (typeof REQUEST_DECISION_KINDS)[number] | null;
  reason: Reason | null;
  note: string | null;
  decided_at: string;
  decided_turn: number;
}

export interface Comment {
  comment_id: number;
  seq: number;
  card_id: number | null;
  text: string;
  created_at: string;
  updated_at: string | null;
}

// label は shared/model/card.ts の cardLabel が作る値。
// content は、loadActions・loadUserRequests を withBodies が true で呼んだときだけ付く。
export interface CardSummary {
  key: string;
  card_id: number;
  parts: CardPart[];
  label?: string;
  changed: boolean;
  content?: CardContent;
}

export interface Action {
  seq: number;
  title: string;
  question: string | null;
  ok_forecast: Level;
  need_forecast: Level;
  on_ok: string;
  on_ng: string;
  replaces_seq: number | null;
  created_at: string;
  created_turn: number;
  choices: Choice[];
  cards: CardSummary[];
}

export type ActionDetail = Action & {
  decisions: DecisionRow[];
  comments: Comment[];
  replaced_by: number | null;
};

// REQUEST_TYPES は、shared/store/schema-items.ts が CHECK 制約と列の型に使う。
// なので、変えるときは表を作り直す migration が要る（CONTRIBUTING.md）。
export const REQUEST_TYPES = ["work", "report"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const EXAMPLE_KINDS = ["action", ...REQUEST_TYPES] as const;
export type ExampleKind = (typeof EXAMPLE_KINDS)[number];

export type RequestChoice =
  | {
      key: string;
      label: string;
      kind: "completed";
      reason: null;
      recommended: boolean;
    }
  | {
      key: string;
      label: string;
      kind: "withdrawn";
      reason: Reason;
      recommended: boolean;
    };

export interface UserRequest {
  seq: number;
  title: string;
  type: RequestType;
  question: string | null;
  choices: RequestChoice[];
  cards: CardSummary[];
  replaces_seq: number | null;
  created_at: string;
  created_turn: number;
}

export type UserRequestDetail = UserRequest & {
  decisions: RequestDecisionRow[];
  comments: Comment[];
  replaced_by: number | null;
};

// from_action_seq は、Action から移した Deferral では移す前の Action の seq で、それ以外の Deferral では null。
export interface Deferral {
  seq: number;
  title: string;
  revisit_when: string;
  from_action_seq: number | null;
  created_at: string;
  created_turn: number;
}

// resumed_seq は、kind が resumed なら後回しを戻した Action の seq で、withdrawn なら null。
export type DeferralDetail = Deferral & {
  decision: {
    kind: "resumed" | "withdrawn";
    reason: Reason | null;
    resumed_seq: number | null;
    note: string | null;
    decided_at: string;
    decided_turn: number;
  } | null;
};

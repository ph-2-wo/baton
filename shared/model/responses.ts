// apps/ui/client のバンドルからも読むので、zod を読まない。
import type {
  Action,
  ActionDetail,
  Comment,
  DecisionRow,
  Deferral,
  ExampleKind,
  RequestDecisionRow,
  UserRequest,
  UserRequestDetail,
} from "./actions";
import type { FileOpenWay } from "../file-path";
import type { Reason } from "./limits";
import type { UserDeletedNotice } from "./requests";

export interface PendingResponse {
  actions: Action[];
  requests: UserRequest[];
  deferrals: Deferral[];
  page_url?: string;
}

export interface ItemsResponse {
  items: (
    | ({ item_kind: "action" } & ActionDetail)
    | ({ item_kind: "request" } & UserRequestDetail)
  )[];
}

export interface RegisterResponse {
  seq: number;
  cards: { key: string; card_id: number; changed: boolean }[];
  warning?: {
    pending?: number;
    long_cards?: { key: string; index: number; length: number }[];
    tall_cards?: { key: string; screens: number }[];
    action_cards?: number;
  };
  sent_back_in_a_row?: number;
  user_deleted?: UserDeletedNotice[];
}

export interface Inbox {
  choices: {
    seq: number;
    title: string;
    choice_key: string | null;
    label: string | null;
    kind: "approved" | "withdrawn" | null;
    reason: Reason | null;
    decided_at: string;
    sent_back_in_a_row?: number;
  }[];
  request_done: {
    seq: number;
    title: string;
    done: boolean;
    choice_key: string | null;
    label: string | null;
    kind: "completed" | "withdrawn" | null;
    reason: Reason | null;
    decided_at: string;
    sent_back_in_a_row?: number;
  }[];
  comments: {
    comment_id: number;
    seq: number;
    title: string;
    card: { key: string; label?: string } | null;
    text: string;
    state: "new" | "edited" | "deleted";
    at: string;
  }[];
  request_comments: {
    comment_id: number;
    seq: number;
    title: string;
    card: { key: string; label?: string } | null;
    text: string;
    state: "new" | "edited" | "deleted";
    at: string;
  }[];
}

export interface TurnResponse {
  turn: number;
  pending_seqs: number[];
  pending_request_seqs: number[];
  pending_report_seqs: number[];
  pending_deferral_seqs: number[];
  stale_turns: number;
  stale_seqs: number[];
  stale_request_seqs: number[];
  inbox: Inbox;
}

// chain_comments は、chain の全部のバージョンに書いた Comment で、comment_id の順に並ぶ。
// どのバージョンに出すかは、apps/ui/client/src/chainComments.ts の commentsAt が決める。
export type ScreenAction = Omit<ActionDetail, "comments"> &
  ScreenHistory & {
    current: DecisionRow | null;
    editable: boolean;
    chain_comments: Comment[];
  };
export type ScreenRequest = UserRequest &
  ScreenHistory & {
    current: RequestDecisionRow | null;
    editable: boolean;
    chain_comments: Comment[];
  };
// comment_templates は、作った順（id の順）に並ぶ。
export interface CommentTemplate {
  id: number;
  body: string;
}
export interface ScreenExample {
  id: number;
  kind: ExampleKind;
  session_id: string;
  workspace: string;
  seq: number;
  title: string;
}
export type ScreenScope = "open" | "all";
export interface ScreenData {
  turn: number;
  workspace: string;
  agent: string | null;
  place: string | null;
  actions: ScreenAction[];
  requests: ScreenRequest[];
}

export interface ScreenHistory {
  chain: number[];
  seen_through: number | null;
  compared_with: number | null;
  changed_since_seen: number[];
  older_cards: number[];
  removed_cards: RemovedCardRef[];
}

export interface RemovedCardRef {
  key: string;
  label?: string;
  removed_in: number;
  after: string | null;
}

export type EarlierVersion =
  | ({ item_kind: "action" } & Omit<ActionDetail, "comments">)
  | ({ item_kind: "request" } & Omit<UserRequestDetail, "comments">);

// versions は古い順で、問い合わせた seq の items の行そのものは含まない。
export interface EarlierVersionsResponse {
  versions: EarlierVersion[];
}

export interface FileOpened {
  how: FileOpenWay;
}

// apps/ui/client のバンドルからも読むので、zod を読まない。
import type { FileOpenWay } from "../file-path";
import type { Choice, RequestChoice, RequestType } from "./actions";
import type { CardInput } from "./card";
import type { Level, Reason } from "./limits";

interface Replaces {
  seq: number;
  reason: Reason;
  note?: string | undefined;
}

export interface RegisterRequest {
  title: string;
  question?: string | undefined;
  choices?: Choice[] | undefined;
  cards: CardInput[];
  order?: string[] | undefined;
  ok_forecast: Level;
  need_forecast: Level;
  on_ok: string;
  on_ng: string;
  replaces?: Replaces | undefined;
  resumes?: number | undefined;
  terms?: TermInput[] | undefined;
}

export type ApprovalRequest =
  { partial?: false | undefined } | { partial: true; note: string };

export interface WithdrawalRequest {
  reason: Reason;
  note?: string | undefined;
}

export interface UserRequestRegistration {
  title: string;
  type?: RequestType | undefined;
  question?: string | undefined;
  choices?: RequestChoice[] | null | undefined;
  cards: CardInput[];
  order?: string[] | undefined;
  replaces?: Replaces | undefined;
  terms?: TermInput[] | undefined;
}

export interface TermInput {
  term: string;
  body: string;
}

// workspace は、この Term の body を登録したセッションの sessions.workspace。
export type Term = TermInput & { id: number; workspace: string };

// session_id は、この ScreenTerm の body を登録したセッションの id。
export type ScreenTerm = Term & { session_id: string };

export type UserDeletedTerm = Term & { deleted_at: string };

export interface UserDeletedNotice {
  id: number;
  term: string;
  deleted_at: string;
}

export interface TermSaved {
  id: number;
  term: string;
  updated_at: string;
  user_deleted?: UserDeletedNotice[] | undefined;
}

export interface TermBodyInput {
  body: string;
}

export interface TermBodySaved {
  id: number;
  term: string;
  updated_at: string;
}

export interface TermBodyDeleted {
  id: number;
  term: string;
  deleted_at: string;
}

export interface TermBodyRestored {
  id: number;
  term: string;
}

export interface CompletionRequest {
  note?: string | undefined;
}

export interface DeferralRegistration {
  title: string;
  revisit_when: string;
}

export interface DeferRequest {
  revisit_when: string;
  note?: string | undefined;
}

// ts は、ターンを始めた時刻。
// agent と place の値の一覧は閉じない。
export interface TurnRequest {
  workspace: string;
  agent?: string | undefined;
  place?: string | undefined;
  ts?: string | undefined;
  prompt?: string | undefined;
  prompt_omitted?: 0 | 1 | undefined;
}

export interface ChoiceRequest {
  key: string | null;
}
export interface CommentRequest {
  card_id?: number | undefined;
  text: string;
}
export interface CommentEditRequest {
  text: string;
}
export interface CommentTemplateRequest {
  body: string;
}
export interface DoneRequest {
  done: boolean;
  choice_key?: string | undefined;
}
export interface FileOpeningRequest {
  path: string;
  how: FileOpenWay;
}

export type ErrorCode =
  | "invalid_value"
  | "unauthorized"
  | "session_not_found"
  | "action_not_found"
  | "user_request_not_found"
  | "item_not_found"
  | "deferral_not_found"
  | "comment_not_found"
  | "term_not_found"
  | "comment_template_not_found"
  | "example_not_found"
  | "already_decided"
  | "replaces_not_pending"
  | "resumes_not_pending"
  | "too_many_pending"
  | "too_many_comment_templates"
  | "too_many_examples"
  | "route_not_found"
  | "method_not_allowed"
  | "upgrade_required"
  | "forbidden_origin"
  | "forbidden_host"
  | "file_not_linked"
  | "file_not_found"
  | "file_open_failed";

export interface ErrorResponse {
  error: ErrorCode;
  field?: string;
  message: string;
}

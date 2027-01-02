// URL・リクエスト・レスポンスの形を変えるときは、apps/ui/src/ のルートと一緒に変える。
import type {
  Comment,
  DecisionRow,
  RequestDecisionRow,
} from "../../../../shared/model/actions";
import type {
  ErrorCode,
  FileOpeningRequest,
  ScreenTerm,
  TermBodyDeleted,
  TermBodyRestored,
} from "../../../../shared/model/requests";
import type {
  CommentTemplate,
  EarlierVersionsResponse,
  FileOpened,
  ScreenData,
  ScreenExample,
  ScreenScope,
} from "../../../../shared/model/responses";
import type { SessionSummary } from "../../../../shared/store/sessions";
import { openSocket, type ChangeEvents } from "./changeSocket";
import { lastBody, rememberBody } from "./etagBodies";

export { forgetBodies } from "./etagBodies";

export type ScreenPayload = ScreenData & {
  sessions: SessionSummary[];
  terms: ScreenTerm[];
  comment_templates: CommentTemplate[];
  examples: ScreenExample[];
};

export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("network error", { cause });
  }
}

// SendError の message は開発者向けの英語の文なので、UI の文言に使わず、failureKind.ts の failureKind で code から分ける。
export class SendError extends Error {
  readonly status: number;
  readonly code: ErrorCode | undefined;
  constructor(status: number, message: string, code?: ErrorCode) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const sessionBase = (sessionId: string) =>
  `/sessions/${encodeURIComponent(sessionId)}`;

const messageOf = (data: unknown): string | undefined =>
  typeof data === "object" &&
  data !== null &&
  "message" in data &&
  typeof data.message === "string"
    ? data.message
    : undefined;

const codeOf = (data: unknown): ErrorCode | undefined =>
  typeof data === "object" &&
  data !== null &&
  "error" in data &&
  typeof data.error === "string"
    ? // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- apps/ui/src/ が返す失敗のレスポンスの error は ErrorCode（shared/model/requests.ts）。
      (data.error as ErrorCode)
    : undefined;

// API の失敗は call が呼び出し1回につき1回 console に残すので、呼ぶ側では残さない。
// API を通っていない例外は、呼ぶ側が failureKind.ts の logUnexpected で残す。
const isServerSide = (e: unknown) =>
  e instanceof NetworkError ||
  (e instanceof SendError && (e.code === undefined || e.status >= 500));

async function call<T>(
  method: string,
  url: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await send<T>(method, url, body, signal);
  } catch (e) {
    (isServerSide(e) ? console.error : console.warn)(
      `${method} ${url} failed`,
      e,
    );
    throw e;
  }
}

async function send<T>(
  method: string,
  url: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const last = method === "GET" ? lastBody(url) : undefined;
  const init: RequestInit = {
    method,
    headers: {
      "content-type": "application/json",
      ...(last === undefined ? {} : { "if-none-match": last.etag }),
    },
  };
  if (signal !== undefined) {
    init.signal = signal;
  }
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  const res = await fetched(url, init);
  const { ok, data } = await received(res, last, (text) => {
    const etag = res.headers.get("etag");
    if (method === "GET" && etag !== null) {
      rememberBody(url, { etag, text });
    }
  });
  if (!ok) {
    throw new SendError(
      res.status,
      messageOf(data) ?? String(res.status),
      codeOf(data),
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- レスポンスの body に T を付ける型アサーションで、形は apps/ui/src/ のルートが返すもので決まる。
  return data as T;
}

async function fetched(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e) {
    throw new NetworkError(e);
  }
}

// 304 は、持っていた本文を、200 と同じに返す。
// remember は、200 番台の本文だけを渡されて呼ばれる。
async function received(
  res: Response,
  last: { text: string } | undefined,
  remember: (text: string) => void,
): Promise<{ ok: boolean; data: unknown }> {
  const notModified = res.status === 304 && last !== undefined;
  const text = notModified ? last.text : await res.text();
  if (res.ok) {
    remember(text);
  }
  try {
    return { ok: res.ok || notModified, data: JSON.parse(text) };
  } catch {
    // body が JSON でないレスポンス（認証で拒まれたときのページなど）は、{} として読む。
    return { ok: res.ok || notModified, data: {} };
  }
}

// 時間切れを付けるのは、画面に戻ったときの読み直しが、走っている読み込みを待つため（TanStack Query の cancelRefetch: false）。
// 返らない通信が残ると、その後の読み直しが全部それを待って止まる。
const LOAD_TIMEOUT_MS = 15_000;

export const loadScreen = (sessionId: string, scope: ScreenScope) =>
  call<ScreenPayload>(
    "GET",
    `${sessionBase(sessionId)}/data?scope=${scope}`,
    undefined,
    AbortSignal.timeout(LOAD_TIMEOUT_MS),
  );

export type { ChangeEvents, ChangeSocket } from "./changeSocket";

export const openChanges = (sessionId: string, on: ChangeEvents) =>
  openSocket(`${sessionBase(sessionId)}/changes`, on);

export const putChoice = (sessionId: string, seq: number, key: string | null) =>
  call<{ current: DecisionRow }>(
    "PUT",
    `${sessionBase(sessionId)}/actions/${seq}/choice`,
    { key },
  );

export const putDone = (
  sessionId: string,
  seq: number,
  done: boolean,
  choiceKey?: string,
) =>
  call<{ current: RequestDecisionRow }>(
    "PUT",
    `${sessionBase(sessionId)}/user-requests/${seq}/done`,
    choiceKey === undefined ? { done } : { done, choice_key: choiceKey },
  );

export const imageUrl = (sessionId: string, imageId: string) =>
  `/images/${encodeURIComponent(sessionId)}/${encodeURIComponent(imageId)}`;

export type ItemKind = "action" | "request";

const itemPath = (kind: ItemKind) =>
  kind === "action" ? "actions" : "user-requests";

export const loadEarlierVersions = (
  sessionId: string,
  kind: ItemKind,
  seq: number,
) =>
  call<EarlierVersionsResponse>(
    "GET",
    `${sessionBase(sessionId)}/${itemPath(kind)}/${seq}/earlier-versions`,
    undefined,
    AbortSignal.timeout(LOAD_TIMEOUT_MS),
  );

export const postComment = (
  sessionId: string,
  kind: ItemKind,
  seq: number,
  text: string,
  cardId: number | null,
) =>
  call<Comment>(
    "POST",
    `${sessionBase(sessionId)}/${itemPath(kind)}/${seq}/comments`,
    cardId === null ? { text } : { text, card_id: cardId },
  );

export const patchComment = (
  sessionId: string,
  commentId: number,
  text: string,
) =>
  call<{ updated_at: string }>(
    "PATCH",
    `${sessionBase(sessionId)}/comments/${commentId}`,
    { text },
  );

export const deleteComment = (sessionId: string, commentId: number) =>
  call<{ deleted_at: string }>(
    "DELETE",
    `${sessionBase(sessionId)}/comments/${commentId}`,
  );

export const deleteTermBody = (sessionId: string, id: number) =>
  call<TermBodyDeleted>(
    "DELETE",
    `${sessionBase(sessionId)}/term-bodies/${id}`,
  );

export const restoreTermBody = (sessionId: string, id: number) =>
  call<TermBodyRestored>(
    "POST",
    `${sessionBase(sessionId)}/term-bodies/${id}/restoration`,
  );

export const postExample = (sessionId: string, kind: ItemKind, seq: number) =>
  call<ScreenExample>(
    "POST",
    `${sessionBase(sessionId)}/${itemPath(kind)}/${seq}/example`,
  );

export const deleteExample = (sessionId: string, id: number) =>
  call<{ removed_at: string }>(
    "DELETE",
    `${sessionBase(sessionId)}/examples/${id}`,
  );

export const restoreExample = (sessionId: string, id: number) =>
  call<ScreenExample>(
    "POST",
    `${sessionBase(sessionId)}/examples/${id}/restoration`,
  );

export const postCommentTemplate = (sessionId: string, body: string) =>
  call<CommentTemplate>("POST", `${sessionBase(sessionId)}/comment-templates`, {
    body,
  });

export const patchCommentTemplate = (
  sessionId: string,
  id: number,
  body: string,
) =>
  call<{ updated_at: string }>(
    "PATCH",
    `${sessionBase(sessionId)}/comment-templates/${id}`,
    { body },
  );

export const deleteCommentTemplate = (sessionId: string, id: number) =>
  call<{ deleted_at: string }>(
    "DELETE",
    `${sessionBase(sessionId)}/comment-templates/${id}`,
  );

export const postFileOpening = (sessionId: string, body: FileOpeningRequest) =>
  call<FileOpened>("POST", `${sessionBase(sessionId)}/file-openings`, body);

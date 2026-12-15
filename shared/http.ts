import { zValidator } from "@hono/zod-validator";
import type { Context, ErrorHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import {
  COMMENT_TEMPLATE_MAX_COUNT,
  EXAMPLE_LIMITS,
  PENDING_LIMITS,
} from "./model/limits";
import { decodeSegment, parseSeqParam } from "./model/parse";
import type { ErrorCode, ErrorResponse } from "./model/requests";
import { issueOf } from "./model/validation";
import type { Failure } from "./store/db";

const MAX_BODY_BYTES = 64 * 1024;

// Hono の c.json が既定で付ける Content-Type には charset が無いので、JSON_TYPE で charset=utf-8 を付ける。
const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };

export const json = (c: Context, status: ContentfulStatusCode, body: unknown) =>
  c.json(body, status, JSON_TYPE);

export class ApiError extends HTTPException {
  readonly body: ErrorResponse;
  constructor(
    status: ContentfulStatusCode,
    code: ErrorCode,
    message: string,
    field?: string,
  ) {
    super(status, { message });
    this.body =
      field === undefined
        ? { error: code, message }
        : { error: code, field, message };
  }
}

export const invalid = (p: { field?: string; message: string }) =>
  new ApiError(400, "invalid_value", p.message, p.field);

const FAILURES: Record<
  Exclude<Failure["error"], "invalid_value">,
  { status: ContentfulStatusCode; message: string }
> = {
  session_not_found: {
    status: 404,
    message: "session not found; start a turn first",
  },
  action_not_found: { status: 404, message: "action not found" },
  user_request_not_found: { status: 404, message: "user request not found" },
  item_not_found: { status: 404, message: "action or user request not found" },
  deferral_not_found: { status: 404, message: "deferral not found" },
  comment_not_found: {
    status: 404,
    message: "comment not found or already deleted",
  },
  comment_template_not_found: {
    status: 404,
    message: "comment template not found or already deleted",
  },
  term_not_found: { status: 404, message: "term not found or already deleted" },
  example_not_found: {
    status: 404,
    message: "example not found or already removed",
  },
  already_decided: {
    status: 409,
    message:
      "already decided by the agent, replaced by a newer action, or already moved to a deferral that is not decided yet",
  },
  replaces_not_pending: {
    status: 409,
    message:
      "the action or user request to replace does not exist, is already decided, or was approved on the screen",
  },
  resumes_not_pending: {
    status: 409,
    message: "the deferral to resume does not exist or is already decided",
  },
  too_many_pending: {
    status: 409,
    message: `at most ${PENDING_LIMITS.max} pending actions per session`,
  },
  too_many_comment_templates: {
    status: 409,
    message: `at most ${COMMENT_TEMPLATE_MAX_COUNT} comment templates; delete one first`,
  },
  too_many_examples: {
    status: 409,
    message: `at most ${EXAMPLE_LIMITS.marked} examples; remove one first`,
  },
  file_not_linked: {
    status: 403,
    message:
      "path is not linked from the cards of this session, or the session does not run on the user's computer",
  },
};

export function failure(f: Failure): ApiError {
  if (f.error === "invalid_value") {
    return invalid(f);
  }
  return new ApiError(
    FAILURES[f.error].status,
    f.error,
    FAILURES[f.error].message,
  );
}

export const onError: ErrorHandler = (err, c) => {
  if (err instanceof ApiError) {
    return json(c, err.status, err.body);
  }
  throw err;
};

// Hono は HEAD のリクエストを GET のルートに渡すので、allow が HEAD を 405 で断る。
export const allow = (...methods: string[]) =>
  createMiddleware(async (c, next) => {
    if (!methods.includes(c.req.method)) {
      throw new ApiError(
        405,
        "method_not_allowed",
        `use ${methods.join(" or ")}`,
      );
    }
    await next();
  });

export interface PathIds {
  Variables: { sessionId: string; id: number; term: string };
}

// rawSegments は、パスが /sessions/{session_id}/{任意の 1 区切り}/{id} の並びである前提で読む。
// apps/ui/src の /sessions/ の下のルートを足すときは、この並びに合わせる。
// Hono の c.req.param() はデコードできない % をそのまま残して返すので、rawSegments はリクエストの URL のパスから取る。
// rawSegments はデコードしないので、呼び出し側が decodeSegment でデコードする。
export function rawSegments(c: Context): {
  session: string;
  id: string | undefined;
} {
  const [, , session = "", , id] = new URL(c.req.url).pathname.split("/", 5);
  return { session, id };
}

export const pathIds = (idField = "seq") =>
  createMiddleware<PathIds>(async (c, next) => {
    const { session: rawSession, id: rawId } = rawSegments(c);
    const sessionId = decodeSegment(rawSession);
    if (sessionId === undefined) {
      throw invalid({
        field: "session_id",
        message: "session_id must be a non-empty string",
      });
    }
    c.set("sessionId", sessionId);
    if (rawId !== undefined) {
      const id = parseSeqParam(rawId, idField);
      if (!id.ok) {
        throw invalid(id);
      }
      c.set("id", id.value);
    }
    await next();
  });

const limit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw invalid({ message: `body must be at most ${MAX_BODY_BYTES} bytes` });
  },
});

// Hono の json の validator は、Content-Type が JSON でない body を読まずに {} とし、空の body を壊れた JSON として断る。
// そのため、body を先に読み、JSON の Content-Type を付け直す。
const readJson = createMiddleware(async (c, next) =>
  limit(c, async () => {
    const raw = await c.req.raw.text();
    const body = raw.trim() === "" ? "{}" : raw;
    try {
      JSON.parse(body);
    } catch {
      throw invalid({ message: "body must be valid JSON" });
    }
    const headers = new Headers(c.req.raw.headers);
    headers.set("content-type", "application/json");
    // 空の body は {} に替えるので、元の Content-Length ヘッダーは持ち越さない。
    headers.delete("content-length");
    // eslint-disable-next-line unicorn/no-invalid-fetch-options -- method は元のリクエスト（body を受けるルート）のものを引き継ぐ。
    c.req.raw = new Request(c.req.raw, { headers, body });
    await next();
  }),
);

export const jsonBody = <T extends z.ZodType>(schema: T) =>
  [
    readJson,
    zValidator("json", schema, (r) => {
      if (!r.success) {
        throw invalid(issueOf(r.error));
      }
    }),
  ] as const;

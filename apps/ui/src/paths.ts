import { createMiddleware } from "hono/factory";
import { ApiError, allow, pathIds } from "../../../shared/http";
import type { UiApp } from "./bindings";

export const isUpgrade = (header: string | undefined) =>
  header?.toLowerCase() === "websocket";

// sameOrigin を置くのは、ブラウザが、ほかの origin のページからのリクエストにも cookie を付けうるため。
// Hono の CSRF Protection ミドルウェアは使わない。
// Content-Type が application/json のリクエストを、Origin ヘッダーを検証せずに通すため。
// apps/ui/client/src/api.ts は、書き込みを、同じ origin への fetch で、application/json で送る。
// WebSocket の接続要求は GET でも照らすのは、ブラウザが、ほかの origin のページからの接続要求を CORS で止めないため。
const sameOrigin = createMiddleware(async (c, next) => {
  if (
    (c.req.method !== "GET" || isUpgrade(c.req.header("upgrade"))) &&
    c.req.header("origin") !== new URL(c.req.url).origin
  ) {
    throw new ApiError(
      403,
      "forbidden_origin",
      "writes are accepted only from this page",
    );
  }
  await next();
});

export const DATA = "/sessions/:session_id/data";
export const CHANGES = "/sessions/:session_id/changes";
export const CHOICE = "/sessions/:session_id/actions/:seq/choice";
export const ACTION_COMMENTS = "/sessions/:session_id/actions/:seq/comments";
export const COMMENT = "/sessions/:session_id/comments/:comment_id";
export const COMMENT_TEMPLATES = "/sessions/:session_id/comment-templates";
export const COMMENT_TEMPLATE = "/sessions/:session_id/comment-templates/:id";
export const ACTION_EXAMPLE = "/sessions/:session_id/actions/:seq/example";
export const REQUEST_EXAMPLE =
  "/sessions/:session_id/user-requests/:seq/example";
export const EXAMPLE = "/sessions/:session_id/examples/:id";
export const EXAMPLE_RESTORATION =
  "/sessions/:session_id/examples/:id/restoration";
export const TERM_BODY = "/sessions/:session_id/term-bodies/:id";
export const TERM_BODY_RESTORATION =
  "/sessions/:session_id/term-bodies/:id/restoration";
export const DONE = "/sessions/:session_id/user-requests/:seq/done";
export const REQUEST_COMMENTS =
  "/sessions/:session_id/user-requests/:seq/comments";
export const FILE_OPENINGS = "/sessions/:session_id/file-openings";
export const ACTION_EARLIER_VERSIONS =
  "/sessions/:session_id/actions/:seq/earlier-versions";
export const REQUEST_EARLIER_VERSIONS =
  "/sessions/:session_id/user-requests/:seq/earlier-versions";

// Hono は登録した順に middleware と handler を実行するので、checkPaths はルートより先に呼ぶ。
export function checkPaths(app: UiApp) {
  app.use(DATA, allow("GET"), pathIds());
  app.use(CHANGES, allow("GET"), sameOrigin, pathIds());
  app.use(ACTION_EARLIER_VERSIONS, allow("GET"), pathIds());
  app.use(REQUEST_EARLIER_VERSIONS, allow("GET"), pathIds());
  app.use(CHOICE, allow("PUT"), sameOrigin, pathIds());
  app.use(ACTION_COMMENTS, allow("POST"), sameOrigin, pathIds());
  app.use(COMMENT, allow("PATCH", "DELETE"), sameOrigin, pathIds("comment_id"));
  app.use(COMMENT_TEMPLATES, allow("POST"), sameOrigin, pathIds());
  app.use(
    COMMENT_TEMPLATE,
    allow("PATCH", "DELETE"),
    sameOrigin,
    pathIds("id"),
  );
  app.use(ACTION_EXAMPLE, allow("POST"), sameOrigin, pathIds());
  app.use(REQUEST_EXAMPLE, allow("POST"), sameOrigin, pathIds());
  app.use(EXAMPLE, allow("DELETE"), sameOrigin, pathIds("id"));
  app.use(EXAMPLE_RESTORATION, allow("POST"), sameOrigin, pathIds("id"));
  app.use(TERM_BODY, allow("DELETE"), sameOrigin, pathIds());
  app.use(TERM_BODY_RESTORATION, allow("POST"), sameOrigin, pathIds());
  app.use(DONE, allow("PUT"), sameOrigin, pathIds());
  app.use(REQUEST_COMMENTS, allow("POST"), sameOrigin, pathIds());
  app.use(FILE_OPENINGS, allow("POST"), sameOrigin, pathIds());
}

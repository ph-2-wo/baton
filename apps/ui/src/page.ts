import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { rawSegments } from "../../../shared/http";
import { decodeSegment } from "../../../shared/model/parse";
import type { ScreenScope } from "../../../shared/model/responses";
import { sessionExists } from "../../../shared/store/db";
import { listSessions } from "../../../shared/store/sessions";
import type { UiApp, UiContext } from "./bindings";
import { renderMessage } from "./message";
import { text } from "./text";

const sessionPath = (sessionId: string) =>
  `/sessions/${encodeURIComponent(sessionId)}`;

export const mapsKeyMeta = (key: string) =>
  `<meta name="maps-embed-key" content="${key.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}">`;

// String.prototype.replace に文字列を渡すと、キーの中の $ が置換パターンとして読まれるので、位置で切ってつなぐ。
export function withMapsKey(index: string, key: string) {
  const at = index.search(/<\/head>/iu);
  return at === -1
    ? index
    : index.slice(0, at) + mapsKeyMeta(key) + index.slice(at);
}

// c.html は既定で Content-Type を text/html; charset=UTF-8 にする。
// なので、text/html; charset=utf-8 を渡す（test/ui-page.test.ts が確かめる値）。
export const html = (
  c: Context,
  status: ContentfulStatusCode,
  body: string,
  headers: Record<string, string> = {},
) =>
  c.html(body, status, {
    "Content-Type": "text/html; charset=utf-8",
    ...headers,
  });

export function parseScope(raw: string | undefined): ScreenScope | undefined {
  if (raw === undefined || raw === "open") {
    return "open";
  }
  if (raw === "all") {
    return "all";
  }
  return undefined;
}

// パスの形は apps/api/src/turns.ts の pageUrl と揃える。
async function sessionPage(c: UiContext) {
  if (c.req.method !== "GET") {
    return html(c, 405, renderMessage(text("serverPage.viewOnly")), {
      allow: "GET",
    });
  }
  const sessionId = decodeSegment(rawSegments(c).session);
  if (sessionId === undefined) {
    return html(c, 404, renderMessage(text("notice.pageNotFound")));
  }
  const scope = parseScope(c.req.query("scope"));
  if (scope === undefined) {
    return html(c, 400, renderMessage(text("serverPage.badScope")));
  }
  if (!(await sessionExists(c.env.DB, sessionId))) {
    return html(c, 404, renderMessage(text("notice.sessionNotFound")));
  }
  const index = await c.env.ASSETS.indexHtml();
  const key = c.env.MAPS_EMBED_KEY?.trim();
  return html(c, 200, key ? withMapsKey(index, key) : index);
}

export function registerPages(app: UiApp) {
  app.get("/", async (c) => {
    const [first] = await listSessions(c.env.DB);
    if (!first) {
      return html(c, 404, renderMessage(text("serverPage.noSessions")));
    }
    return c.redirect(sessionPath(first.id), 302);
  });

  app.all("/sessions/:session_id", sessionPage);

  // ASSETS の indexHtml を呼んでよいのは、セッションを確かめる sessionPage だけ。
  // 下の /index.html のルートは、dist の index.html の代わりに回されたリクエストを受ける。
  // 回すのは、local/ui-listener.ts の UI_PATHS のような、dist より先にリクエストを受ける path の一覧。
  app.all("/index.html", (c) =>
    html(c, 404, renderMessage(text("notice.pageNotFound"))),
  );
}

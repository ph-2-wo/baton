import { ApiError, failure, json } from "../../../shared/http";
import { listCommentTemplates } from "../../../shared/store/comment-templates";
import { loadEarlierVersions } from "../../../shared/store/earlier-versions";
import { listExamples } from "../../../shared/store/examples";
import { loadScreenData } from "../../../shared/store/screen-data";
import { listSessions } from "../../../shared/store/sessions";
import { listScreenTerms } from "../../../shared/store/terms";
import { screenVersions } from "../../../shared/store/versions";
import type { UiApp, UiContext } from "./bindings";
import { parseScope } from "./page";
import {
  ACTION_EARLIER_VERSIONS,
  DATA,
  REQUEST_EARLIER_VERSIONS,
} from "./paths";
import { importRelayKey, relayEarlierVersions, relayScreenData } from "./relay";

// If-None-Match は、弱い比較で照らす（RFC 9110 の 13.1.2）。
function matchesEtag(header: string | undefined, etag: string): boolean {
  const opaque = (tag: string) => tag.trim().replace(/^W\//u, "");
  return (
    header?.split(",").some((tag) => opaque(tag) === opaque(etag)) === true
  );
}

async function screenData(c: UiContext) {
  const scope = parseScope(c.req.query("scope"));
  if (scope === undefined) {
    throw new ApiError(
      400,
      "invalid_value",
      "scope must be open or all",
      "scope",
    );
  }
  // バージョン番号をデータより先に読むのは、読む間の書き込みで、古い番号に新しいデータを組ませないため。
  const etag = `W/"${(await screenVersions(c.env.DB, c.var.sessionId)).join("-")}"`;
  if (matchesEtag(c.req.header("if-none-match"), etag)) {
    c.header("etag", etag);
    return c.body(null, 304);
  }
  const [r, sessions, terms, commentTemplates, examples] = await Promise.all([
    loadScreenData(c.env.DB, c.var.sessionId, scope),
    listSessions(c.env.DB),
    listScreenTerms(c.env.DB),
    listCommentTemplates(c.env.DB),
    listExamples(c.env.DB),
  ]);
  if (!r.ok) {
    throw failure(r);
  }
  const key = await importRelayKey(c.env.IMAGE_RELAY_KEY);
  c.header("etag", etag);
  return json(c, 200, {
    ...(await relayScreenData(key, r.value)),
    sessions,
    terms,
    comment_templates: commentTemplates,
    examples,
  });
}

function registerEarlierVersions(
  app: UiApp,
  path: typeof ACTION_EARLIER_VERSIONS | typeof REQUEST_EARLIER_VERSIONS,
  kind: "action" | "request",
) {
  app.get(path, async (c) => {
    const r = await loadEarlierVersions(
      c.env.DB,
      c.var.sessionId,
      kind,
      c.var.id,
    );
    if (!r.ok) {
      throw failure(r);
    }
    const key = await importRelayKey(c.env.IMAGE_RELAY_KEY);
    return json(c, 200, await relayEarlierVersions(key, r.value));
  });
}

export function registerData(app: UiApp) {
  app.get(DATA, screenData);
  registerEarlierVersions(app, ACTION_EARLIER_VERSIONS, "action");
  registerEarlierVersions(app, REQUEST_EARLIER_VERSIONS, "request");
}

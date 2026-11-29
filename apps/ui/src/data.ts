import { ApiError, failure, json } from "../../../shared/http";
import { listCommentTemplates } from "../../../shared/store/comment-templates";
import { loadCardHistory } from "../../../shared/store/card-history";
import { loadScreenData } from "../../../shared/store/screen-data";
import { listSessions } from "../../../shared/store/sessions";
import { listScreenTerms } from "../../../shared/store/terms";
import type { UiApp, UiContext } from "./bindings";
import { parseScope } from "./page";
import { ACTION_HISTORY, DATA, REQUEST_HISTORY } from "./paths";
import { importRelayKey, relayCardHistory, relayScreenData } from "./relay";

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
  const [r, sessions, terms, commentTemplates] = await Promise.all([
    loadScreenData(c.env.DB, c.var.sessionId, scope),
    listSessions(c.env.DB),
    listScreenTerms(c.env.DB),
    listCommentTemplates(c.env.DB),
  ]);
  if (!r.ok) {
    throw failure(r);
  }
  const key = await importRelayKey(c.env.IMAGE_RELAY_KEY);
  return json(c, 200, {
    ...(await relayScreenData(key, r.value)),
    sessions,
    terms,
    comment_templates: commentTemplates,
  });
}

function registerHistory(
  app: UiApp,
  path: typeof ACTION_HISTORY | typeof REQUEST_HISTORY,
  kind: "action" | "request",
) {
  app.get(path, async (c) => {
    const r = await loadCardHistory(c.env.DB, c.var.sessionId, kind, c.var.id);
    if (!r.ok) {
      throw failure(r);
    }
    const key = await importRelayKey(c.env.IMAGE_RELAY_KEY);
    return json(c, 200, await relayCardHistory(key, r.value));
  });
}

export function registerData(app: UiApp) {
  app.get(DATA, screenData);
  registerHistory(app, ACTION_HISTORY, "action");
  registerHistory(app, REQUEST_HISTORY, "request");
}

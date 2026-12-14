import { failure, json } from "../../../shared/http";
import {
  markExample,
  removeExample,
  restoreExample,
} from "../../../shared/store/examples";
import type { UiApp } from "./bindings";
import {
  ACTION_EXAMPLE,
  EXAMPLE,
  EXAMPLE_RESTORATION,
  REQUEST_EXAMPLE,
} from "./paths";

export function registerExamples(app: UiApp, now: () => string) {
  for (const [path, kind] of [
    [ACTION_EXAMPLE, "action"],
    [REQUEST_EXAMPLE, "request"],
  ] as const) {
    app.post(path, async (c) => {
      const r = await markExample(
        c.env.DB,
        c.var.sessionId,
        kind,
        c.var.id,
        now(),
      );
      if (!r.ok) {
        throw failure(r);
      }
      return json(c, 201, r.value);
    });
  }

  app.delete(EXAMPLE, async (c) => {
    const r = await removeExample(c.env.DB, c.var.sessionId, c.var.id, now());
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, r.value);
  });

  app.post(EXAMPLE_RESTORATION, async (c) => {
    const r = await restoreExample(c.env.DB, c.var.sessionId, c.var.id, now());
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 201, r.value);
  });
}

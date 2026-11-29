import { failure, json } from "../../../shared/http";
import {
  deleteTermBody,
  restoreTermBodyDeletedFromScreen,
} from "../../../shared/store/terms";
import type { UiApp } from "./bindings";
import { TERM_BODY, TERM_BODY_RESTORATION } from "./paths";

export function registerTermBodies(app: UiApp, now: () => string) {
  app.delete(TERM_BODY, async (c) => {
    const r = await deleteTermBody(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
      "user",
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, r.value);
  });

  app.post(TERM_BODY_RESTORATION, async (c) => {
    const r = await restoreTermBodyDeletedFromScreen(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 201, r.value);
  });
}

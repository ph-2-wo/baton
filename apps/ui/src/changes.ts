import { createMiddleware } from "hono/factory";
import { ApiError } from "../../../shared/http";
import type { AppEnv, UiApp } from "./bindings";
import { CHANGES, isUpgrade } from "./paths";

export function registerChanges(app: UiApp) {
  app.get(CHANGES, (c) => {
    if (!isUpgrade(c.req.header("upgrade"))) {
      throw new ApiError(426, "upgrade_required", "connect with a WebSocket");
    }
    return c.env.CHANGES.connect(c, c.var.sessionId);
  });
}

const READS = new Set(["GET", "HEAD"]);

// 応答を返す前に changed を待つのは、実行環境によっては、待たない Promise が応答の後に切られることがあるため。
export const notifyWrites = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  if (!READS.has(c.req.method) && c.res.ok) {
    await c.env.CHANGES.changed();
  }
});

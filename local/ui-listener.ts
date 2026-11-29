import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type MiddlewareHandler } from "hono";
import { onError } from "../shared/http";

export interface UiListenerOptions {
  distDir: string;
  guard: MiddlewareHandler;
  // createUi が作った app の fetch。
  ui: (request: Request) => Response | Promise<Response>;
}

const UI_PATHS = new Set(["/", "/index.html"]);

export function uiListener({ distDir, guard, ui }: UiListenerOptions) {
  const app = new Hono();
  app.onError(onError);
  app.use(guard);
  app.use(async (c, next) => {
    if (UI_PATHS.has(c.req.path)) {
      return ui(c.req.raw);
    }
    return next();
  });
  app.use(serveStatic({ root: distDir }));
  app.all("*", (c) => ui(c.req.raw));
  return app;
}

import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type MiddlewareHandler } from "hono";
import { onError } from "../shared/http";

export interface UiListenerOptions {
  distDir: string;
  guard: MiddlewareHandler;
  // createUi が作った app の fetch。
  // env は、@hono/node-server の serve が渡したものを写さずに渡す（local/node-changes.ts の nodeChangeFeed）。
  ui: (request: Request, env: object) => Response | Promise<Response>;
}

const UI_PATHS = new Set(["/", "/index.html"]);

export function uiListener({ distDir, guard, ui }: UiListenerOptions) {
  const app = new Hono<{ Bindings: object }>();
  app.onError(onError);
  app.use(guard);
  app.use(async (c, next) => {
    if (UI_PATHS.has(c.req.path)) {
      return ui(c.req.raw, c.env);
    }
    return next();
  });
  app.use(serveStatic({ root: distDir }));
  app.all("*", (c) => ui(c.req.raw, c.env));
  return app;
}

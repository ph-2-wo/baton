import type { Env, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { ApiError } from "../shared/http";

export interface HostOriginGuardOptions {
  port: number;
  allowOwnOrigin: boolean;
}

export function hostOriginGuard<E extends Env>({
  port,
  allowOwnOrigin,
}: HostOriginGuardOptions): MiddlewareHandler<E> {
  const hosts = [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`];
  const origins = allowOwnOrigin ? hosts.map((h) => `http://${h}`) : [];
  return createMiddleware<E>(async (c, next) => {
    // hosts の検査を外すと、DNS rebinding で届くリクエストを通してしまう。
    const host = c.req.header("host")?.toLowerCase();
    if (host === undefined || !hosts.includes(host)) {
      throw new ApiError(403, "forbidden_host", "unexpected Host header");
    }
    const origin = c.req.header("origin")?.toLowerCase();
    if (origin !== undefined && !origins.includes(origin)) {
      throw new ApiError(403, "forbidden_origin", "unexpected Origin header");
    }
    await next();
  });
}

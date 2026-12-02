import type { AddressInfo } from "node:net";
import { createMiddleware } from "hono/factory";
import { afterAll } from "vitest";
import { WebSocketServer } from "ws";
import type { UiBindings } from "../apps/ui/src/bindings";
import { createUi } from "../apps/ui/src/ui";
import { nodeChangeFeed } from "../local/node-changes";
import { sqliteDb } from "../local/sqlite-db";
import { close, listen, withBindings, type Listening } from "../local/start";
import { ApiError } from "../shared/http";
import {
  describeChangeFeedContract,
  wsConnection,
  type ChangeFeedUnderTest,
} from "./change-feed-contract";
import { INDEX_HTML, fakeBucket } from "./helpers";
import { migratedDatabase } from "./sqlite-db";

const AUTH_HEADER = "x-test-auth";

const auth = createMiddleware(async (c, next) => {
  if (c.req.header(AUTH_HEADER) !== "ok") {
    throw new ApiError(401, "unauthorized", "no test auth");
  }
  await next();
});

const running: Listening[] = [];

afterAll(async () => {
  await Promise.all(running.splice(0).map(close));
});

// local/start.ts と同じ listen と withBindings で、createUi の app を WebSocket の接続要求ごと受ける。
async function open(): Promise<ChangeFeedUnderTest> {
  const feed = nodeChangeFeed();
  const ui = createUi({ auth });
  const env: UiBindings = {
    DB: sqliteDb(migratedDatabase()),
    ASSETS: { indexHtml: () => Promise.resolve(INDEX_HTML) },
    MEDIA: fakeBucket().bucket,
    CHANGES: feed,
  };
  const listening = await listen({
    fetch: withBindings((request, served) => ui.fetch(request, served), env),
    port: 0,
    sockets: new WebSocketServer({ noServer: true }),
  });
  running.push(listening);
  const { port } = listening.server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${String(port)}`;
  const path = (sessionId: string) =>
    `/sessions/${encodeURIComponent(sessionId)}/changes`;
  return {
    notifier: feed,
    connect: (sessionId, { origin: sent = origin, authorized = true } = {}) =>
      wsConnection(`ws://127.0.0.1:${String(port)}${path(sessionId)}`, {
        ...(sent === null ? {} : { origin: sent }),
        ...(authorized ? { [AUTH_HEADER]: "ok" } : {}),
      }),
    plainGet: async (sessionId) =>
      (
        await fetch(`${origin}${path(sessionId)}`, {
          headers: { [AUTH_HEADER]: "ok" },
        })
      ).status,
    idle: () => Promise.resolve(),
  };
}

describeChangeFeedContract("Node.js (local/node-changes.ts)", open);

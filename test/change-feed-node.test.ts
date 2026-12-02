import type { AddressInfo } from "node:net";
import {
  serve,
  type ServerType,
  type WebSocketServerLike,
} from "@hono/node-server";
import { createMiddleware } from "hono/factory";
import { afterAll } from "vitest";
import { WebSocketServer } from "ws";
import type { UiBindings } from "../apps/ui/src/bindings";
import { createUi } from "../apps/ui/src/ui";
import { nodeChangeFeed } from "../local/node-changes";
import { sqliteDb } from "../local/sqlite-db";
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

const running: { server: ServerType; sockets: WebSocketServer }[] = [];

afterAll(async () => {
  for (const { server, sockets } of running.splice(0)) {
    for (const ws of sockets.clients) {
      ws.terminate();
    }
    await new Promise<void>((done) => {
      server.close(() => {
        done();
      });
    });
  }
});

// local/start.ts の screenListener と同じく、serve が渡した env に UiBindings を足して createUi の app に渡す。
async function open(): Promise<ChangeFeedUnderTest> {
  const feed = nodeChangeFeed();
  const ui = createUi({ auth });
  const env: UiBindings = {
    DB: sqliteDb(migratedDatabase()),
    ASSETS: { indexHtml: () => Promise.resolve(INDEX_HTML) },
    MEDIA: fakeBucket().bucket,
    CHANGES: feed,
  };
  const sockets = new WebSocketServer({ noServer: true });
  const server = await new Promise<ServerType>((ready) => {
    const s = serve(
      {
        fetch: (request, served: object) =>
          ui.fetch(request, Object.assign(served, env)),
        port: 0,
        hostname: "127.0.0.1",
        // ws の WebSocketServer の型は options.noServer を省けるので、WebSocketServerLike に合わない。
        websocket: { server: sockets as unknown as WebSocketServerLike },
      },
      () => {
        ready(s);
      },
    );
  });
  running.push({ server, sockets });
  const { port } = server.address() as AddressInfo;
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

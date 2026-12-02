import { upgradeWebSocket } from "@hono/node-server";
import type { WSContext } from "hono/ws";
import {
  CHANGED_MESSAGE,
  PING,
  PONG,
  type ChangeFeed,
} from "../shared/changes";

// connect に渡す c.env は、@hono/node-server の serve が渡した env のオブジェクトそのものにする。
// upgradeWebSocket がそのオブジェクトに接続の印を書き、serve の側が同じオブジェクトから読むため。
export function nodeChangeFeed(): ChangeFeed {
  const sockets = new Set<WSContext>();
  return {
    connect: (c) =>
      upgradeWebSocket(c, {
        onOpen: (_e, ws) => {
          sockets.add(ws);
        },
        onMessage: (e, ws) => {
          if (e.data === PING) {
            ws.send(PONG);
          }
        },
        onClose: (_e, ws) => {
          sockets.delete(ws);
        },
      }),
    changed: () => {
      for (const ws of sockets) {
        try {
          ws.send(CHANGED_MESSAGE);
        } catch (e) {
          console.error("changes: failed to send", e);
        }
      }
      return Promise.resolve();
    },
  };
}

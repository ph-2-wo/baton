import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  CHANGED_MESSAGE,
  PING,
  PONG,
  type ChangeNotifier,
} from "../shared/changes";

export interface Connection {
  // 受けた順に、まだ読んでいない知らせを1つ返す。
  // ms のうちに届かなければ null を返す。
  next(ms?: number): Promise<string | null>;
  send(text: string): void;
  close(): Promise<void>;
}

interface ConnectOptions {
  // null なら Origin ヘッダーを付けない。
  // 省くと、画面の origin を付ける。
  origin?: string | null;
  // false なら、画面のアプリの auth の middleware が断る要求にする。
  authorized?: boolean;
}

// connect と plainGet は、createUi（apps/ui/src/ui.ts）の GET /sessions/{session_id}/changes を通す。
export interface ChangeFeedUnderTest {
  notifier: ChangeNotifier;
  connect(
    sessionId: string,
    options?: ConnectOptions,
  ): Promise<Connection | { refused: number }>;
  plainGet(sessionId: string): Promise<number>;
  // 実装が、繋いだまま何も送らない間に休めるなら、休ませる。
  idle(): Promise<void>;
}

const opened = (c: Connection | { refused: number }): Connection => {
  if ("refused" in c) {
    throw new Error(`expected a connection, but got ${String(c.refused)}`);
  }
  return c;
};

// open は、テストごとに呼ぶ。
// 前のテストの接続が残る実装でも、各テストは、自分が繋いだ後に呼んだ changed の知らせだけを読む。
export function describeChangeFeedContract(
  name: string,
  open: () => Promise<ChangeFeedUnderTest>,
) {
  describe(`ChangeFeed on ${name}`, () => {
    const session = () => `s-${crypto.randomUUID()}`;

    it("sends only the changed message to every connected screen of every session", async () => {
      const feed = await open();
      const a = session();
      const [a1, a2, b] = [
        opened(await feed.connect(a)),
        opened(await feed.connect(a)),
        opened(await feed.connect(session())),
      ];
      await feed.notifier.changed();
      expect(await Promise.all([a1.next(), a2.next(), b.next()])).toEqual([
        CHANGED_MESSAGE,
        CHANGED_MESSAGE,
        CHANGED_MESSAGE,
      ]);
      await Promise.all([a1.close(), a2.close(), b.close()]);
    });

    it("answers ping with pong", async () => {
      const feed = await open();
      const c = opened(await feed.connect(session()));
      c.send(PING);
      expect(await c.next()).toBe(PONG);
      await c.close();
    });

    it("resolves changed with no screen connected and after a screen closed, and keeps sending to the others", async () => {
      const feed = await open();
      await expect(feed.notifier.changed()).resolves.toBeUndefined();
      const gone = opened(await feed.connect(session()));
      const stays = opened(await feed.connect(session()));
      await gone.close();
      await expect(feed.notifier.changed()).resolves.toBeUndefined();
      expect(await stays.next()).toBe(CHANGED_MESSAGE);
      await stays.close();
    });

    it("still sends to a screen after the implementation idled", async () => {
      const feed = await open();
      const c = opened(await feed.connect(session()));
      await feed.idle();
      await feed.notifier.changed();
      expect(await c.next()).toBe(CHANGED_MESSAGE);
      c.send(PING);
      expect(await c.next()).toBe(PONG);
      await c.close();
    });

    it("refuses a connection request from another origin or without an origin with 403", async () => {
      const feed = await open();
      for (const origin of ["https://evil.example", null]) {
        expect({
          origin,
          got: await feed.connect(session(), { origin }),
        }).toEqual({
          origin,
          got: { refused: 403 },
        });
      }
    });

    it("refuses a connection request that the screen app's auth refuses", async () => {
      const feed = await open();
      const got = await feed.connect(session(), { authorized: false });
      expect(
        "refused" in got ? got.refused : "connected",
      ).toBeGreaterThanOrEqual(400);
    });

    it("answers a GET that is not a connection request with 426", async () => {
      const feed = await open();
      expect(await feed.plainGet(session())).toBe(426);
    });
  });
}

// ws の WebSocket で繋ぐ。
// Node.js の組み込みの WebSocket は、断られた接続要求の status を返さないので使わない。
export function wsConnection(
  url: string,
  headers: Record<string, string>,
): Promise<Connection | { refused: number }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const unread: string[] = [];
    const waiters: (() => void)[] = [];
    ws.on("message", (data: Buffer) => {
      unread.push(data.toString("utf8"));
      for (const w of waiters.splice(0)) {
        w();
      }
    });
    ws.on("unexpected-response", (_req, res) => {
      resolve({ refused: res.statusCode ?? 0 });
      res.resume();
      ws.terminate();
    });
    ws.on("error", reject);
    const closed = new Promise<void>((done) => {
      ws.on("close", () => {
        done();
      });
    });
    ws.on("open", () => {
      resolve({
        next: (ms = 2000) =>
          new Promise((done) => {
            let waiting = true;
            const timer = setTimeout(() => {
              waiting = false;
              done(null);
            }, ms);
            const take = () => {
              if (!waiting) {
                return;
              }
              const message = unread.shift();
              if (message === undefined) {
                waiters.push(take);
                return;
              }
              waiting = false;
              clearTimeout(timer);
              done(message);
            };
            take();
          }),
        send: (text) => {
          ws.send(text);
        },
        close: async () => {
          ws.close();
          await closed;
        },
      });
    });
  });
}

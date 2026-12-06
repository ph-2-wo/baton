import { mkdir, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  serve,
  type ServerType,
  type WebSocketServerLike,
} from "@hono/node-server";
import { Hono } from "hono";
import { WebSocketServer } from "ws";
import type { ChangeFeed } from "../shared/changes";
import { onError } from "../shared/http";
import { createApi } from "../apps/api/src/api";
import type { AppEnv as ApiAppEnv } from "../apps/api/src/bindings";
import type { AppEnv as UiAppEnv, UiBindings } from "../apps/ui/src/bindings";
import { createUi } from "../apps/ui/src/ui";
import { handleUpload } from "../apps/upload/src/upload";
import { applyMigrations } from "./apply-migrations";
import { hasCode } from "./errno";
import { fileAssets } from "./file-assets";
import { localFileOpener } from "./file-opener";
import { fsImageBucket } from "./fs-image-bucket";
import type { ImageBucket } from "../shared/image";
import type { Db } from "../shared/store/db";
import { hostOriginGuard } from "./host-origin-guard";
import { readOrCreateKey } from "./key-file";
import { nodeChangeFeed } from "./node-changes";
import { HOST, type Settings } from "./settings";
import { sqliteDb } from "./sqlite-db";
import { uiListener } from "./ui-listener";

export interface StartOptions {
  distDir: string;
  migrationsDir: string;
  log?: (line: string) => void;
}

export interface Running {
  // listener を閉じ、データベースを閉じる。
  stop(): Promise<void>;
}

const noLog = () => {
  // startLocal で、StartOptions の log を渡されなかったときの既定にする。
};

const origin = (port: number) => `http://${HOST}:${String(port)}`;

const socketServerLike = (sockets: WebSocketServer) =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- ws の WebSocketServer の型は options.noServer を省けるので、WebSocketServerLike に合わない。
  sockets as unknown as WebSocketServerLike;

export interface Listening {
  server: ServerType;
  sockets: WebSocketServer | undefined;
}

// serve が渡した env のオブジェクトそのものに bindings を足すのは、local/node-changes.ts の nodeChangeFeed のため。
export const withBindings =
  (
    fetch: (request: Request, env: object) => Response | Promise<Response>,
    bindings: object,
  ) =>
  (request: Request, served: object) =>
    fetch(request, Object.assign(served, bindings));

export function listen({ fetch, port, sockets }: Listener): Promise<Listening> {
  return new Promise((resolve, reject) => {
    const server = serve({
      fetch,
      port,
      hostname: HOST,
      ...(sockets === undefined
        ? {}
        : { websocket: { server: socketServerLike(sockets) } }),
    });
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      resolve({ server, sockets });
    });
  });
}

// WebSocket を先に切るのは、upgrade した接続を closeAllConnections が切らず、切らないと server の close が終わらないため。
export function close({ server, sockets }: Listening): Promise<void> {
  for (const ws of sockets?.clients ?? []) {
    ws.terminate();
  }
  return new Promise((resolve) => {
    server.close(() => {
      resolve();
    });
    if ("closeAllConnections" in server) {
      server.closeAllConnections();
    }
  });
}

async function assertBuilt(distDir: string) {
  try {
    await stat(join(distDir, "index.html"));
  } catch (cause) {
    throw new Error(
      `${join(distDir, "index.html")} is not there; run "npm run build:ui" first`,
      { cause },
    );
  }
}

export interface Listener {
  fetch: (request: Request, env: object) => Response | Promise<Response>;
  port: number;
  // WebSocket の接続要求を受ける listener だけが持つ。
  sockets?: WebSocketServer;
}

interface Keys {
  upload: string;
  relay: string;
}

interface Resources {
  db: Db;
  media: ImageBucket;
  changes: ChangeFeed;
  keys: Keys;
}

function apiListener(
  settings: Settings,
  { db, media, changes, keys }: Resources,
): Listener {
  const api = createApi({
    auth: hostOriginGuard<ApiAppEnv>({
      port: settings.apiPort,
      allowOwnOrigin: false,
    }),
  });
  const env = {
    DB: db,
    MEDIA: media,
    CHANGES: changes,
    UI_URL: origin(settings.uiPort),
    IMAGE_UPLOAD_URL: origin(settings.uploadPort),
    IMAGE_UPLOAD_KEY: keys.upload,
  };
  return {
    fetch: (request) => api.fetch(request, env),
    port: settings.apiPort,
  };
}

function screenListener(
  settings: Settings,
  distDir: string,
  { db, media, changes, keys }: Resources,
): Listener {
  const guard = { port: settings.uiPort, allowOwnOrigin: true };
  const ui = createUi({ auth: hostOriginGuard<UiAppEnv>(guard) });
  const opener = localFileOpener(process.platform);
  const env: UiBindings = {
    DB: db,
    MEDIA: media,
    CHANGES: changes,
    ASSETS: fileAssets(distDir),
    IMAGE_RELAY_KEY: keys.relay,
    ON_USER_COMPUTER: true,
    ...(opener === undefined ? {} : { FILE_OPENER: opener }),
  };
  const app = uiListener({
    distDir,
    guard: hostOriginGuard(guard),
    ui: withBindings((request, served) => ui.fetch(request, served), env),
  });
  return {
    fetch: (request, served) => app.fetch(request, served),
    port: settings.uiPort,
    sockets: new WebSocketServer({ noServer: true }),
  };
}

function uploadListener(
  settings: Settings,
  { media, keys }: Resources,
): Listener {
  const app = new Hono()
    .onError(onError)
    .use(hostOriginGuard({ port: settings.uploadPort, allowOwnOrigin: false }))
    .all("*", (c) =>
      handleUpload(
        c.req.raw,
        { MEDIA: media, IMAGE_UPLOAD_KEY: keys.upload },
        Math.floor(Date.now() / 1000),
      ),
    );
  return { fetch: (request) => app.fetch(request), port: settings.uploadPort };
}

// API と画面に同じ changes を渡すのは、API への書き込みを、画面に繋いだ WebSocket に送るため。
function listenersOf(
  settings: Settings,
  distDir: string,
  db: Db,
  keys: Keys,
): Listener[] {
  const resources: Resources = {
    db,
    media: fsImageBucket(join(settings.dataDir, "images")),
    changes: nodeChangeFeed(),
    keys,
  };
  return [
    apiListener(settings, resources),
    screenListener(settings, distDir, resources),
    uploadListener(settings, resources),
  ];
}

async function readKeys(dataDir: string): Promise<Keys> {
  const [upload, relay] = await Promise.all([
    readOrCreateKey(join(dataDir, "image-upload-key")),
    readOrCreateKey(join(dataDir, "image-relay-key")),
  ]);
  return { upload, relay };
}

// 次のリリースで、この関数と呼び出しを消す。
export async function renameLegacyDatabase(dataDir: string): Promise<void> {
  const exists = async (name: string) => {
    try {
      await stat(join(dataDir, name));
      return true;
    } catch (e) {
      if (hasCode(e, "ENOENT")) {
        return false;
      }
      throw e;
    }
  };
  if ((await exists("baton.sqlite")) || !(await exists("next-action.sqlite"))) {
    return;
  }
  // 途中で止まっても次の起動で残りを移せるよう、本体を最後に変える。
  for (const suffix of ["-wal", "-shm", ""]) {
    if (await exists(`next-action.sqlite${suffix}`)) {
      await rename(
        join(dataDir, `next-action.sqlite${suffix}`),
        join(dataDir, `baton.sqlite${suffix}`),
      );
    }
  }
}

export async function startLocal(
  settings: Settings,
  { distDir, migrationsDir, log = noLog }: StartOptions,
): Promise<Running> {
  await assertBuilt(distDir);
  await mkdir(settings.dataDir, { recursive: true, mode: 0o700 });

  await renameLegacyDatabase(settings.dataDir);
  const raw = new DatabaseSync(join(settings.dataDir, "baton.sqlite"));
  const servers: Listening[] = [];
  // Running の stop は何回呼んでもよく、どの呼び出しも、listener とデータベースが閉じ終わるまで待つ。
  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= (async () => {
      await Promise.all(servers.splice(0).map(close));
      raw.close();
    })());
  try {
    raw.exec("PRAGMA journal_mode = WAL");
    const db = sqliteDb(raw);
    const applied = await applyMigrations(db, migrationsDir);
    log(applied ? "database: migrations applied" : "database: up to date");
    const keys = await readKeys(settings.dataDir);
    for (const listener of listenersOf(settings, distDir, db, keys)) {
      servers.push(await listen(listener));
    }
    log(`mcp: ${origin(settings.apiPort)}/mcp`);
    log(`ui: ${origin(settings.uiPort)}`);
    log(`data: ${settings.dataDir}`);
    return { stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { serve, type ServerType } from "@hono/node-server";
import { Hono } from "hono";
import { onError } from "../shared/http";
import { createApi } from "../apps/api/src/api";
import type { AppEnv as ApiAppEnv } from "../apps/api/src/bindings";
import type { AppEnv as UiAppEnv } from "../apps/ui/src/bindings";
import { createUi } from "../apps/ui/src/ui";
import { handleUpload } from "../apps/upload/src/upload";
import { applyMigrations } from "./apply-migrations";
import { fileAssets } from "./file-assets";
import { fsImageBucket } from "./fs-image-bucket";
import type { ImageBucket } from "../shared/image";
import type { Db } from "../shared/store/db";
import { hostOriginGuard } from "./host-origin-guard";
import { readOrCreateKey } from "./key-file";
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

function listen(
  fetch: (request: Request) => Response | Promise<Response>,
  port: number,
): Promise<ServerType> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch, port, hostname: HOST });
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

function close(server: ServerType): Promise<void> {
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

interface Listener {
  fetch: (request: Request) => Response | Promise<Response>;
  port: number;
}

interface Keys {
  upload: string;
  relay: string;
}

function apiListener(
  settings: Settings,
  db: Db,
  media: ImageBucket,
  keys: Keys,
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
  db: Db,
  media: ImageBucket,
  keys: Keys,
): Listener {
  const guard = { port: settings.uiPort, allowOwnOrigin: true };
  const ui = createUi({ auth: hostOriginGuard<UiAppEnv>(guard) });
  const env = {
    DB: db,
    MEDIA: media,
    ASSETS: fileAssets(distDir),
    IMAGE_RELAY_KEY: keys.relay,
  };
  const app = uiListener({
    distDir,
    guard: hostOriginGuard(guard),
    ui: (request) => ui.fetch(request, env),
  });
  return { fetch: (request) => app.fetch(request), port: settings.uiPort };
}

function uploadListener(
  settings: Settings,
  media: ImageBucket,
  keys: Keys,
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

function listenersOf(
  settings: Settings,
  distDir: string,
  db: Db,
  keys: Keys,
): Listener[] {
  const media = fsImageBucket(join(settings.dataDir, "images"));
  return [
    apiListener(settings, db, media, keys),
    screenListener(settings, distDir, db, media, keys),
    uploadListener(settings, media, keys),
  ];
}

async function readKeys(dataDir: string): Promise<Keys> {
  const [upload, relay] = await Promise.all([
    readOrCreateKey(join(dataDir, "image-upload-key")),
    readOrCreateKey(join(dataDir, "image-relay-key")),
  ]);
  return { upload, relay };
}

export async function startLocal(
  settings: Settings,
  { distDir, migrationsDir, log = noLog }: StartOptions,
): Promise<Running> {
  await assertBuilt(distDir);
  await mkdir(settings.dataDir, { recursive: true, mode: 0o700 });

  const raw = new DatabaseSync(join(settings.dataDir, "next-action.sqlite"));
  const servers: ServerType[] = [];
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
    for (const { fetch, port } of listenersOf(settings, distDir, db, keys)) {
      servers.push(await listen(fetch, port));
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

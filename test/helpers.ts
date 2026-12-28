import type { DatabaseSync } from "node:sqlite";
import type { MiddlewareHandler } from "hono";
import { expect } from "vitest";
import type { ImageBucket } from "../shared/image";
import { listCommentTemplates } from "../shared/store/comment-templates";
import { listExamples } from "../shared/store/examples";
import type { Db } from "../shared/store/db";
import { loadScreenData } from "../shared/store/screen-data";
import { listSessions } from "../shared/store/sessions";
import { listScreenTerms } from "../shared/store/terms";
import { resourceKey } from "../shared/store/versions";
import type { Assets } from "../apps/ui/src/bindings";
import { handleRequest } from "../apps/ui/src/ui";
import { createAgent, uploadImage } from "./agent";
import { NOW, S } from "./constants";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

export { NOW, S };
export const UI_ORIGIN = "https://ui.example.test";

export const itemId = (kind: "action" | "request", seq: number, session = S) =>
  `(SELECT id FROM items WHERE session_id = '${session}' AND item_kind = '${kind}' AND seq = ${seq})`;

type Call = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<{ status: number; body: Record<string, unknown> }>;

export type Auth = MiddlewareHandler;
export const allow: Auth = (_c, next) => next();
export const refuse =
  (respond: () => Response): Auth =>
  () =>
    Promise.resolve(respond());

export const INDEX_HTML =
  '<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>';

const fakeAssets = (): Assets => ({
  indexHtml: () => Promise.resolve(INDEX_HTML),
});

export function fakeBucket() {
  const objects = new Map<
    string,
    { bytes: Uint8Array<ArrayBuffer>; contentType: string }
  >();
  const bucket: ImageBucket = {
    create(key, bytes, contentType) {
      if (objects.has(key)) {
        return Promise.resolve("exists");
      }
      objects.set(key, { bytes: new Uint8Array(bytes), contentType });
      return Promise.resolve("created");
    },
    has(key) {
      return Promise.resolve(objects.has(key));
    },
    get(key) {
      const o = objects.get(key);
      if (o === undefined) {
        return Promise.resolve(null);
      }
      return Promise.resolve({
        body: new Blob([o.bytes]).stream(),
        contentType: o.contentType,
      });
    },
  };
  return { bucket, objects };
}

export const IMAGE_BYTES = {
  png: new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
  ]),
  jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
  gif: new TextEncoder().encode("GIF89a..."),
  webp: new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "),
} as const;

// LEGACY_SESSION_LIST_SQL はアプリでは使わない。
// pending_item_keys と last_turn_at を使う今の SQL と結果を比べる基準として残す。
export const LEGACY_SESSION_LIST_SQL = `SELECT id, workspace, open_actions, open_requests FROM (SELECT s.id, s.workspace,
         (SELECT COUNT(*) FROM pending_items p WHERE p.session_id = s.id AND p.item_kind = 'action') AS open_actions,
         (SELECT COUNT(*) FROM pending_items p WHERE p.session_id = s.id AND p.item_kind = 'request') AS open_requests,
         COALESCE((SELECT MAX(started_at) FROM turns t WHERE t.session_id = s.id), s.created_at) AS last_at
       FROM sessions s
       )
       ORDER BY (open_actions + open_requests > 0) DESC, last_at DESC
       LIMIT 30`;

// 未処理や最後のターンの時刻を変える書き込みが、pending_item_keys と last_turn_at を直す文を足し忘れると、ここで落ちる。
// 一覧の並びを比べないのは、同じ時刻のセッションの順を SQL が決めないため。
export async function expectSessionListInSyncWithSource(raw: DatabaseSync) {
  const rows = (sql: string) => raw.prepare(sql).all();
  expect(
    rows(
      "SELECT session_id, item_kind, item_id FROM pending_item_keys ORDER BY session_id, item_kind, item_id",
    ),
  ).toEqual(
    rows(
      "SELECT session_id, item_kind, id AS item_id FROM pending_items ORDER BY session_id, item_kind, id",
    ),
  );
  expect(rows("SELECT id, last_turn_at FROM sessions ORDER BY id")).toEqual(
    rows(
      "SELECT id, COALESCE((SELECT MAX(started_at) FROM turns t WHERE t.session_id = s.id), s.created_at) AS last_turn_at FROM sessions s ORDER BY id",
    ),
  );
  const listed = await listSessions(sqliteDb(raw));
  if (rows("SELECT id FROM sessions").length > 30) {
    return;
  }
  const byId = (list: { id: string }[]) =>
    list.toSorted((a, b) => a.id.localeCompare(b.id));
  expect(byId(listed)).toEqual(
    byId(rows(LEGACY_SESSION_LIST_SQL) as { id: string }[]),
  );
}

// 画面が読むデータを、data_versions の resource ごとに文字列にする。
async function screenContents(raw: DatabaseSync): Promise<Map<string, string>> {
  const db = sqliteDb(raw);
  const contents = new Map<string, string>();
  const ids = raw.prepare("SELECT id FROM sessions ORDER BY id").all();
  for (const { id } of ids as { id: string }[]) {
    const scopes = await Promise.all([
      loadScreenData(db, id, "open"),
      loadScreenData(db, id, "all"),
    ]);
    contents.set(resourceKey({ session: id }), JSON.stringify(scopes));
  }
  contents.set(resourceKey("sessions"), JSON.stringify(await listSessions(db)));
  contents.set(resourceKey("terms"), JSON.stringify(await listScreenTerms(db)));
  contents.set(
    resourceKey("comment_templates"),
    JSON.stringify(await listCommentTemplates(db)),
  );
  contents.set(resourceKey("examples"), JSON.stringify(await listExamples(db)));
  return contents;
}

const versionsOf = (raw: DatabaseSync) =>
  new Map(
    (
      raw.prepare("SELECT resource, version FROM data_versions").all() as {
        resource: string;
        version: number;
      }[]
    ).map((r) => [r.resource, r.version]),
  );

// 記録するのは changed が呼ばれた回数だけで、テストはこれを直に見ない。
// setup() が、data_versions が上がった書き込みの後に、回数が増えたことを確かめる。
function countingChanges() {
  const feed = {
    count: 0,
    changed: () => {
      feed.count += 1;
      return Promise.resolve();
    },
    connect: () => Promise.resolve(new Response("connect", { status: 200 })),
  };
  return feed;
}

type Watch = <T>(
  label: string,
  notifies: boolean,
  run: () => Promise<T>,
) => Promise<T>;

export function setup(
  raw: DatabaseSync = migratedDatabase(),
  wrap: (db: Db) => Db = (d) => d,
  checkSync = true,
) {
  const db: Db = wrap(sqliteDb(raw));
  const images = fakeBucket();
  const changes = countingChanges();
  // clock.now は、ui・test/mcp-client.ts・test/hook-client.ts の書き込みの時刻。
  const clock = { now: NOW };
  // watch が包むのは、agent・ui・test/mcp-client.ts・test/hook-client.ts の書き込みだけ。
  // upload と、テストが store の関数を直に呼んだ書き込みは包まない。
  // notifies は、書き込みを apps/api・apps/ui のアプリを通して呼ぶときに true にする。
  const watch: Watch = async (label, notifies, run) => {
    if (!checkSync) {
      return run();
    }
    const before = {
      contents: await screenContents(raw),
      versions: versionsOf(raw),
      count: changes.count,
    };
    const out = await run();
    const contents = await screenContents(raw);
    const versions = versionsOf(raw);
    try {
      await expectSessionListInSyncWithSource(raw);
      const changed = [...contents]
        .filter(([k, v]) => before.contents.get(k) !== v)
        .map(([k]) => k);
      const stale = changed.filter(
        (k) => (versions.get(k) ?? 0) <= (before.versions.get(k) ?? 0),
      );
      expect(stale, "data_versions not bumped for changed screen data").toEqual(
        [],
      );
      // 知らせは、data_versions が上がったときでなく、画面が読むデータが変わったときに求める。
      // 見つからない行への UPDATE のように、何も変えずに番号だけを上げて失敗を返す書き込みがあるため。
      if (notifies && changed.length > 0) {
        expect(
          changes.count,
          "changed() not called after the screen data changed",
        ).toBeGreaterThan(before.count);
      }
    } catch (e) {
      if (e instanceof Error) {
        e.message = `after ${label}: ${e.message}`;
      }
      throw e;
    }
    return out;
  };
  const agent = createAgent(db, images.bucket, (label, run) =>
    watch(`write ${label}`, false, run),
  );
  const upload = (
    bytes: Uint8Array<ArrayBuffer>,
    contentType: string,
    session = S,
  ) => uploadImage(images.bucket, bytes, contentType, session);
  // ブラウザの fetch は GET と HEAD 以外のリクエストに Origin ヘッダーを付けるので、ここでも GET 以外に UI_ORIGIN を付ける。
  const ui: Call = async (method, path, body) => {
    const init: RequestInit = {
      method,
      headers: method === "GET" ? {} : { origin: UI_ORIGIN },
    };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }
    const send = async () => {
      const res = await handleRequest(
        new Request(`${UI_ORIGIN}${path}`, init),
        env(),
        allow,
        () => clock.now,
      );
      return { res, text: await res.text() };
    };
    const { res, text } =
      method === "GET"
        ? await send()
        : await watch(`${method} ${path}`, true, send);
    return {
      status: res.status,
      body: (res.headers.get("content-type")?.startsWith("application/json")
        ? JSON.parse(text)
        : { html: text }) as Record<string, unknown>,
    };
  };
  const turn = (workspace = "o/r") =>
    agent.turn({ workspace, agent: "claude-code", place: "cloud" });
  const register = (title: string, extra: Record<string, unknown> = {}) =>
    agent.register(action(title, extra));
  const choose = (seq: number, key: string | null) =>
    ui("PUT", `/sessions/${S}/actions/${seq}/choice`, { key });
  const detail = async (seq: number) => (await agent.action(seq)).body;
  const registerRequest = (
    title: string,
    extra: Record<string, unknown> = {},
  ) =>
    agent.registerRequest({
      title,
      ...(extra.type === "report" && !extra.replaces
        ? { choices: REPORT_CHOICES }
        : {}),
      ...extra,
    });
  const requestDetail = async (seq: number) => (await agent.request(seq)).body;
  const env = () => ({
    DB: db,
    ASSETS: fakeAssets(),
    MEDIA: images.bucket,
    CHANGES: changes,
  });
  return {
    raw,
    db,
    images,
    changes,
    clock,
    watch,
    env,
    agent,
    upload,
    ui,
    turn,
    register,
    choose,
    detail,
    registerRequest,
    requestDetail,
  };
}

export const text = (key: string, body: string, title?: string) => ({
  key,
  part: "text",
  body,
  ...(title ? { title } : {}),
});

const CHOICES = [
  { key: "ok", label: "ok", kind: "approved" },
  { key: "fix", label: "直してほしい", kind: "withdrawn", reason: "sent_back" },
  { key: "no", label: "やらない", kind: "withdrawn", reason: "rejected" },
];

const REPORT_CHOICES = [
  { key: "understood", label: "分かった" },
  {
    key: "unclear",
    label: "分かりにくい",
    kind: "withdrawn",
    reason: "sent_back",
  },
];

export const action = (title: string, extra: Record<string, unknown> = {}) => ({
  title,
  cards: [text("why", "理由")],
  // replaces があるときに choices を付けないのは、registerAction に replaces の Action の choices を引き継がせるため。
  ...(extra.replaces ? {} : { choices: CHOICES }),
  ok_forecast: "high",
  need_forecast: "mid",
  on_ok: "進める",
  on_ng: "止まる",
  ...extra,
});

import assert from "node:assert";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { fsImageBucket } from "../local/fs-image-bucket";
import { readSettings, type Settings } from "../local/settings";
import { renameLegacyDatabase, startLocal, type Running } from "../local/start";
import { imageKey, newImageId } from "../shared/image";
import { importUploadKey, signUploadUrl } from "../shared/image-upload";
import { CHANGED_MESSAGE } from "../shared/changes";
import { wsConnection } from "./change-feed-contract";
import { IMAGE_BYTES } from "./helpers";
import { createTempDirectories } from "./temp-directories";

const newDirectory = createTempDirectories();
const MIGRATIONS = join(import.meta.dirname, "../apps/api/migrations");

const running: Running[] = [];
const occupied: Server[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((r) => r.stop()));
  await Promise.all(
    occupied.splice(0).map(
      (s) =>
        new Promise<void>((done) => {
          s.close(() => {
            done();
          });
        }),
    ),
  );
});

async function freePorts(): Promise<[number, number, number]> {
  const open = () =>
    new Promise<Server>((ready) => {
      const s = createServer();
      s.listen(0, "127.0.0.1", () => {
        ready(s);
      });
    });
  const portOf = (s: Server) => {
    const a = s.address();
    return typeof a === "object" && a !== null ? a.port : 0;
  };
  const [a, b, c] = await Promise.all([open(), open(), open()]);
  const ports: [number, number, number] = [portOf(a), portOf(b), portOf(c)];
  await Promise.all(
    [a, b, c].map(
      (s) =>
        new Promise<void>((done) => {
          s.close(() => {
            done();
          });
        }),
    ),
  );
  return ports;
}

async function newSetup() {
  const root = await newDirectory();
  const distDir = join(root, "dist");
  await mkdir(distDir);
  await writeFile(join(distDir, "index.html"), "<p>index</p>");
  await writeFile(join(distDir, "favicon.png"), "ICON FILE");
  const [apiPort, uiPort, uploadPort] = await freePorts();
  const settings: Settings = {
    ...readSettings({}, join(root, "data")),
    apiPort,
    uiPort,
    uploadPort,
  };
  const options = { distDir, migrationsDir: MIGRATIONS };
  const start = async (log?: (line: string) => void) => {
    const r = await startLocal(settings, {
      ...options,
      ...(log === undefined ? {} : { log }),
    });
    running.push(r);
    return r;
  };
  return { settings, options, start };
}

const get = (
  port: number,
  path: string,
  headers: Record<string, string> = {},
) => fetch(`http://127.0.0.1:${String(port)}${path}`, { headers });

// fetch は Host ヘッダーを変えられないので、node:http で送る。
const sendWithHost = (port: number, host: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, path: "/favicon.png", headers: { host } },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, body });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });

describe("startLocal", () => {
  it("lists the tools of the MCP endpoint on the API port", async () => {
    const { settings, start } = await newSetup();
    await start();
    const res = await fetch(
      `http://127.0.0.1:${String(settings.apiPort)}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      },
    );
    const body = (await res.json()) as {
      result: { tools: { name: string }[] };
    };
    expect(body.result.tools.map((t) => t.name)).toContain(
      "image_upload_create",
    );
  });

  describe("a database from the former name", () => {
    const markerRows = (file: string) => {
      const db = new DatabaseSync(file);
      try {
        return db.prepare("SELECT v FROM marker").all();
      } finally {
        db.close();
      }
    };
    const seedFormer = async (dataDir: string) => {
      await mkdir(dataDir, { recursive: true });
      const db = new DatabaseSync(join(dataDir, "next-action.sqlite"));
      db.exec(
        "CREATE TABLE marker (v TEXT); INSERT INTO marker VALUES ('kept')",
      );
      db.close();
    };

    it("is renamed to baton.sqlite and keeps its data when only the former name exists", async () => {
      const { settings, start } = await newSetup();
      await seedFormer(settings.dataDir);
      const r = await start();
      await r.stop();
      expect(markerRows(join(settings.dataDir, "baton.sqlite"))).toEqual([
        { v: "kept" },
      ]);
      await expect(
        stat(join(settings.dataDir, "next-action.sqlite")),
      ).rejects.toMatchObject({ code: "ENOENT" });
    });

    it.each(["-wal", "-shm"])(
      "renames the %s file along with the database",
      async (suffix) => {
        const { settings } = await newSetup();
        await seedFormer(settings.dataDir);
        await writeFile(
          join(settings.dataDir, `next-action.sqlite${suffix}`),
          "SIDE FILE",
        );
        await renameLegacyDatabase(settings.dataDir);
        expect(
          await readFile(
            join(settings.dataDir, `baton.sqlite${suffix}`),
            "utf8",
          ),
        ).toBe("SIDE FILE");
        await expect(
          stat(join(settings.dataDir, `next-action.sqlite${suffix}`)),
        ).rejects.toMatchObject({ code: "ENOENT" });
      },
    );

    it("is left alone when baton.sqlite exists too", async () => {
      const { settings, start } = await newSetup();
      await seedFormer(settings.dataDir);
      await writeFile(join(settings.dataDir, "baton.sqlite"), "");
      const r = await start();
      await r.stop();
      expect(markerRows(join(settings.dataDir, "next-action.sqlite"))).toEqual([
        { v: "kept" },
      ]);
    });
  });

  it("returns a file of the build output on the UI port", async () => {
    const { settings, start } = await newSetup();
    await start();
    const res = await get(settings.uiPort, "/favicon.png");
    expect(await res.text()).toBe("ICON FILE");
  });

  it("refuses a Host header of another name on all three ports, with forbidden_host in JSON", async () => {
    const { settings, start } = await newSetup();
    await start();
    const refused = { status: 403, error: "forbidden_host" };
    const answers = await Promise.all(
      [settings.apiPort, settings.uiPort, settings.uploadPort].map((port) =>
        sendWithHost(port, "evil.test"),
      ),
    );
    expect(
      answers.map(({ status, body }) => ({
        status,
        error: (JSON.parse(body) as { error: string }).error,
      })),
    ).toEqual([refused, refused, refused]);
  });

  it("refuses a request with an Origin header of another origin on the UI port, with forbidden_origin in JSON", async () => {
    const { settings, start } = await newSetup();
    await start();
    const res = await get(settings.uiPort, "/favicon.png", {
      origin: "http://evil.test",
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "forbidden_origin" });
  });

  it("has the file openings route on the UI port on this OS, for its own origin only", async () => {
    const { settings, start } = await newSetup();
    await start();
    const ui = `http://127.0.0.1:${String(settings.uiPort)}`;
    const open = (headers: Record<string, string>) =>
      fetch(`${ui}/sessions/s1/file-openings`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ path: "/etc/hosts", how: "open" }),
      });
    const refused = await open({});
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: "forbidden_origin" });
    const own = await open({ origin: ui });
    expect(await own.json()).toMatchObject({ error: "session_not_found" });
  });

  it("stores an image put to the upload port with a URL signed by the key in the data directory", async () => {
    const { settings, start } = await newSetup();
    await start();
    const secret = (
      await readFile(join(settings.dataDir, "image-upload-key"), "utf8")
    ).trim();
    const key = await importUploadKey(secret);
    assert(key !== undefined, "no key in the data directory");
    const imageId = newImageId();
    const url = await signUploadUrl(
      key,
      new URL(`http://127.0.0.1:${String(settings.uploadPort)}`),
      {
        sessionId: "s1",
        imageId,
        type: "image/png",
        size: IMAGE_BYTES.png.length,
        expires: Math.floor(Date.now() / 1000) + 60,
      },
    );
    const res = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: IMAGE_BYTES.png,
    });
    expect(res.status).toBe(201);
    const bucket = fsImageBucket(join(settings.dataDir, "images"));
    expect(await bucket.has(imageKey("s1", imageId))).toBe(true);
  });

  it("sends a changed message to a screen connected on the UI port after a write on the API port", async () => {
    const { settings, start } = await newSetup();
    await start();
    const ui = `127.0.0.1:${String(settings.uiPort)}`;
    const c = await wsConnection(`ws://${ui}/sessions/s1/changes`, {
      origin: `http://${ui}`,
    });
    assert(!("refused" in c), "the connection request was refused");
    const res = await fetch(
      `http://127.0.0.1:${String(settings.apiPort)}/hooks/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-baton-session-id": "s1",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "user_prompt_submit", arguments: { cwd: "/w/r" } },
        }),
      },
    );
    expect(res.status).toBe(200);
    expect(await c.next()).toBe(CHANGED_MESSAGE);
    await c.close();
  });

  it("stops while a screen is still connected on the UI port", async () => {
    const { settings, start } = await newSetup();
    const r = await start();
    const ui = `127.0.0.1:${String(settings.uiPort)}`;
    const c = await wsConnection(`ws://${ui}/sessions/s1/changes`, {
      origin: `http://${ui}`,
    });
    assert(!("refused" in c), "the connection request was refused");
    await r.stop();
    await expect(get(settings.uiPort, "/favicon.png")).rejects.toThrow();
  });

  it("closes everything once when stop is called twice at the same time", async () => {
    const { settings, start } = await newSetup();
    const r = await start();
    await Promise.all([r.stop(), r.stop()]);
    await expect(get(settings.apiPort, "/mcp")).rejects.toThrow();
  });

  it("keeps the keys and the database in the data directory over a restart", async () => {
    const { settings, start } = await newSetup();
    const lines: string[] = [];
    const first = await start((l) => {
      lines.push(l);
    });
    const keys = async () =>
      Promise.all(
        ["image-upload-key", "image-relay-key"].map((f) =>
          readFile(join(settings.dataDir, f), "utf8"),
        ),
      );
    const before = await keys();
    await first.stop();
    await start((l) => {
      lines.push(l);
    });
    expect(await keys()).toEqual(before);
    expect(before[0]).not.toBe(before[1]);
    expect(lines.filter((l) => l.startsWith("database:"))).toEqual([
      "database: migrations applied",
      "database: up to date",
    ]);
  });

  it("rejects with the error of the port, and closes what it opened, when a port is in use", async () => {
    const { settings, start } = await newSetup();
    const blocker = createServer();
    occupied.push(blocker);
    await new Promise<void>((ready) => {
      blocker.listen(settings.uiPort, "127.0.0.1", () => {
        ready();
      });
    });
    await expect(start()).rejects.toMatchObject({ code: "EADDRINUSE" });
    await expect(get(settings.apiPort, "/mcp")).rejects.toThrow();
  });

  it("rejects before it creates the data directory when the screen is not built", async () => {
    const { settings, options } = await newSetup();
    await expect(
      startLocal(settings, {
        ...options,
        distDir: join(settings.dataDir, "x"),
      }),
    ).rejects.toThrow("npm run build:ui");
    await expect(stat(settings.dataDir)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

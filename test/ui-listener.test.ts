import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { hostOriginGuard } from "../local/host-origin-guard";
import { uiListener } from "../local/ui-listener";
import { onError } from "../shared/http";
import { createTempDirectories } from "./temp-directories";

const newDirectory = createTempDirectories();
const PORT = 8788;
const HOST = `127.0.0.1:${String(PORT)}`;

async function listener() {
  const parent = await newDirectory();
  const dist = join(parent, "dist");
  await mkdir(join(dist, "assets"), { recursive: true });
  await writeFile(join(dist, "index.html"), "INDEX FILE");
  await writeFile(join(dist, "favicon.png"), "ICON FILE");
  await writeFile(join(dist, "assets/app.js"), "APP FILE");
  await writeFile(join(parent, "secret.txt"), "SECRET FILE");
  const app = new Hono();
  app.onError(onError);
  app.route(
    "/",
    uiListener({
      distDir: dist,
      guard: hostOriginGuard({ port: PORT, allowOwnOrigin: true }),
      ui: (request) =>
        new Response(`ui ${request.method} ${new URL(request.url).pathname}`),
    }),
  );
  return async (
    path: string,
    init: { method?: string; headers?: Record<string, string> } = {},
  ) => {
    const res = await app.request(`http://${HOST}${path}`, {
      method: init.method ?? "GET",
      headers: { host: HOST, ...init.headers },
    });
    return { status: res.status, text: await res.text() };
  };
}

describe("uiListener", () => {
  it.each([
    ["/favicon.png", "ICON FILE"],
    ["/assets/app.js", "APP FILE"],
  ])("returns the file %s of the build output", async (path, text) => {
    expect(await (await listener())(path)).toEqual({ status: 200, text });
  });

  it.each(["/", "/index.html"])(
    "gives %s to ui although index.html is in the build output",
    async (path) => {
      expect(await (await listener())(path)).toEqual({
        status: 200,
        text: `ui GET ${path}`,
      });
    },
  );

  it.each([
    "/sessions/abc",
    "/images/abc/def",
    "/assets/missing.js",
    "/assets/",
  ])(
    "gives %s, which is not a file of the build output, to ui",
    async (path) => {
      expect(await (await listener())(path)).toEqual({
        status: 200,
        text: `ui GET ${path}`,
      });
    },
  );

  it("gives a request that is not GET to ui even for a file of the build output", async () => {
    expect(
      await (
        await listener()
      )("/favicon.png", { method: "POST" }),
    ).toEqual({ status: 200, text: "ui POST /favicon.png" });
  });

  it("does not return a file outside the build output", async () => {
    expect(await (await listener())("/..%2fsecret.txt")).toEqual({
      status: 200,
      text: "ui GET /..%2fsecret.txt",
    });
  });

  it("refuses a Host header of another name before it returns a file", async () => {
    const send = await listener();
    const res = await send("/favicon.png", { headers: { host: "evil.test" } });
    expect(res.status).toBe(403);
    expect(res.text).toContain("forbidden_host");
  });
});

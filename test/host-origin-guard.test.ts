import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { hostOriginGuard } from "../local/host-origin-guard";
import { onError } from "../shared/http";

const PORT = 8788;

function listener(allowOwnOrigin: boolean) {
  const app = new Hono();
  app.onError(onError);
  app.use("*", hostOriginGuard({ port: PORT, allowOwnOrigin }));
  app.all("*", (c) => c.text("ok"));
  return app;
}

async function send(
  allowOwnOrigin: boolean,
  headers: Record<string, string>,
  method = "GET",
) {
  const res = await listener(allowOwnOrigin).request(
    new Request(`http://127.0.0.1:${String(PORT)}/anything`, {
      method,
      headers,
    }),
  );
  const body: unknown = res.ok ? null : await res.json();
  return {
    status: res.status,
    error: res.ok ? null : (body as { error: string }).error,
  };
}

const PASSED = { status: 200, error: null };
const BAD_HOST = { status: 403, error: "forbidden_host" };
const BAD_ORIGIN = { status: 403, error: "forbidden_origin" };

describe("hostOriginGuard Host header", () => {
  it.each(["127.0.0.1:8788", "localhost:8788", "LocalHost:8788"])(
    "accepts %s",
    async (host) => {
      expect(await send(true, { host })).toEqual(PASSED);
    },
  );

  it.each([
    "evil.example:8788",
    "evil.example",
    "127.0.0.1",
    "localhost",
    "127.0.0.1:9999",
    "localhost:9999",
    "127.0.0.1:8788.evil.example",
    "localhost.evil.example:8788",
    "[::1]:8788",
    "127.0.0.2:8788",
    "0.0.0.0:8788",
    "",
  ])("refuses %j", async (host) => {
    expect(await send(true, { host })).toEqual(BAD_HOST);
  });

  it("refuses a request without a Host header", async () => {
    expect(await send(true, {})).toEqual(BAD_HOST);
  });

  it.each(["POST", "PUT", "DELETE", "OPTIONS"])(
    "refuses a %s request to another host",
    async (method) => {
      expect(await send(true, { host: "evil.example:8788" }, method)).toEqual(
        BAD_HOST,
      );
    },
  );
});

describe("hostOriginGuard Origin header on a listener that allows its own origin", () => {
  const host = { host: "127.0.0.1:8788" };

  it("accepts a request without an Origin header", async () => {
    expect(await send(true, host)).toEqual(PASSED);
  });

  it.each([
    "http://127.0.0.1:8788",
    "http://localhost:8788",
    "http://LOCALHOST:8788",
  ])("accepts the Origin %s", async (origin) => {
    expect(await send(true, { ...host, origin })).toEqual(PASSED);
  });

  it.each([
    "https://evil.example",
    "http://evil.example:8788",
    "http://127.0.0.1:9999",
    "http://127.0.0.1",
    "https://127.0.0.1:8788",
    "http://127.0.0.1:8788.evil.example",
    "null",
    "",
  ])("refuses the Origin %j", async (origin) => {
    expect(await send(true, { ...host, origin })).toEqual(BAD_ORIGIN);
  });

  it("answers the Host header's refusal when both headers are wrong", async () => {
    expect(
      await send(true, { host: "evil.example", origin: "http://evil.example" }),
    ).toEqual(BAD_HOST);
  });
});

describe("hostOriginGuard Origin header on a listener that does not allow it", () => {
  const host = { host: "127.0.0.1:8788" };

  it("accepts a request without an Origin header", async () => {
    expect(await send(false, host)).toEqual(PASSED);
  });

  it.each(["http://127.0.0.1:8788", "http://localhost:8788", "null"])(
    "refuses the Origin %s",
    async (origin) => {
      expect(await send(false, { ...host, origin })).toEqual(BAD_ORIGIN);
    },
  );
});

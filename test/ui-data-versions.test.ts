import { describe, expect, it } from "vitest";
import { handleRequest } from "../apps/ui/src/ui";
import { NOW, S, UI_ORIGIN, action, allow, setup } from "./helpers";
import { seeded } from "./ui-fixtures";

type T = ReturnType<typeof setup>;

const get = async (
  t: T,
  path: string,
  headers: Record<string, string> = {},
) => {
  const res = await handleRequest(
    new Request(`${UI_ORIGIN}${path}`, { headers }),
    t.env(),
    allow,
    () => NOW,
  );
  return {
    status: res.status,
    etag: res.headers.get("etag"),
    cache: res.headers.get("cache-control"),
    body: await res.text(),
  };
};

const etagOf = async (t: T) => {
  const { etag } = await get(t, `/sessions/${S}/data`);
  if (etag === null) {
    throw new Error("expected an ETag");
  }
  return etag;
};

describe("data with an ETag", () => {
  it("returns 304 without a body for a matching If-None-Match while nothing changed, keeping no-store", async () => {
    const t = await seeded();
    const etag = await etagOf(t);
    expect(etag).toMatch(/^W\/".+"$/u);
    for (const sent of [etag, etag.slice(2), `"x", ${etag}`]) {
      expect({
        sent,
        got: await get(t, `/sessions/${S}/data`, { "if-none-match": sent }),
      }).toEqual({
        sent,
        got: { status: 304, etag, cache: "no-store", body: "" },
      });
    }
  });

  it("returns 200 with the data for an If-None-Match that does not match", async () => {
    const t = await seeded();
    const r = await get(t, `/sessions/${S}/data`, {
      "if-none-match": 'W/"0-0-0-0"',
    });
    expect(r).toMatchObject({ status: 200, cache: "no-store" });
    expect(JSON.parse(r.body)).toMatchObject({ actions: [{ seq: 1 }] });
  });

  it.each<[string, (t: T) => Promise<unknown>]>([
    ["a press on the screen", (t) => t.choose(1, "go")],
    [
      "an action in another session",
      async (t) => {
        await t.agent.turn({ workspace: "o/r" }, "other");
        await t.agent.register(action("別の"), "other");
      },
    ],
    ["a term", (t) => t.agent.addTerm({ term: "語", body: "説明" })],
    [
      "a comment template",
      (t) => t.ui("POST", `/sessions/${S}/comment-templates`, { body: "定型" }),
    ],
  ])("changes the ETag after %s", async (_, write) => {
    const t = await seeded();
    const before = await etagOf(t);
    await write(t);
    const r = await get(t, `/sessions/${S}/data`, { "if-none-match": before });
    expect(r.status).toBe(200);
    expect(r.etag).not.toBe(before);
  });
});

describe("changes", () => {
  it("answers a GET that is not a WebSocket connection request with 426", async () => {
    const t = setup();
    expect(await get(t, `/sessions/${S}/changes`)).toMatchObject({
      status: 426,
      body: expect.stringContaining("upgrade_required"),
    });
  });

  it("refuses a connection request without this page's Origin with 403, and passes one with it to CHANGES", async () => {
    const t = setup();
    const upgrade = { upgrade: "websocket", connection: "Upgrade" };
    for (const headers of [
      upgrade,
      { ...upgrade, origin: "https://evil.example" },
    ]) {
      expect(await get(t, `/sessions/${S}/changes`, headers)).toMatchObject({
        status: 403,
        body: expect.stringContaining("forbidden_origin"),
      });
    }
    expect(
      await get(t, `/sessions/${S}/changes`, { ...upgrade, origin: UI_ORIGIN }),
    ).toMatchObject({ status: 200, body: "connect" });
  });
});

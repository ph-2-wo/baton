import { describe, expect, it } from "vitest";
import { headMeta, withHead } from "../apps/ui/src/page";
import { handleRequest } from "../apps/ui/src/ui";
import {
  IMAGE_BYTES,
  INDEX_HTML,
  NOW,
  S,
  UI_ORIGIN,
  allow,
  refuse,
  setup,
  type Auth,
} from "./helpers";
import { seeded } from "./ui-fixtures";

function cspOf(headers: Headers) {
  return (headers.get("content-security-policy") ?? "")
    .split(";")
    .map((d) => d.trim());
}

async function page(
  t: ReturnType<typeof setup>,
  path = `/sessions/${S}`,
  init: RequestInit = {},
  auth: Auth = allow,
) {
  const res = await handleRequest(
    new Request(`${UI_ORIGIN}${path}`, init),
    t.env(),
    auth,
    () => NOW,
  );
  return { status: res.status, headers: res.headers, html: await res.text() };
}

describe("page", () => {
  it("returns the built index.html for a session, with the security headers", async () => {
    const t = await seeded();
    for (const path of [`/sessions/${S}`, `/sessions/${S}?scope=all`]) {
      const r = await page(t, path);
      expect(r.status).toBe(200);
      expect(r.html).toBe(INDEX_HTML);
      expect(r.headers.get("content-type")).toBe("text/html; charset=utf-8");
      const csp = cspOf(r.headers);
      for (const d of [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "connect-src 'self'",
        "img-src 'self' data:",
        "manifest-src 'self'",
        "frame-src https://www.google.com",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ]) {
        expect(csp).toContain(d);
      }
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("referrer-policy")).toBe("no-referrer");
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("returns the index.html with the Maps Embed key in a meta before </head>, and as it is when the key is absent or empty", async () => {
    const t = await seeded();
    const get = async (env: Parameters<typeof handleRequest>[1]) =>
      (
        await handleRequest(
          new Request(`${UI_ORIGIN}/sessions/${S}`),
          env,
          allow,
          () => NOW,
        )
      ).text();
    expect(await get({ ...t.env(), MAPS_EMBED_KEY: " AIza-x_1 " })).toBe(
      '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="maps-embed-key" content="AIza-x_1"></head><body><div id="root"></div></body></html>',
    );
    for (const env of [t.env(), { ...t.env(), MAPS_EMBED_KEY: "" }]) {
      expect(await get(env)).toBe(INDEX_HTML);
    }
  });

  it("writes the Maps Embed key into a meta that cannot break out of its attribute", () => {
    expect(headMeta("maps-embed-key", "AIza-x_1")).toBe(
      '<meta name="maps-embed-key" content="AIza-x_1">',
    );
    expect(headMeta("maps-embed-key", 'a"><script>&')).toBe(
      '<meta name="maps-embed-key" content="a&quot;&gt;&lt;script&gt;&amp;">',
    );
  });

  it("puts the key before the first </head> whatever its case, keeps $ in the key as it is, and returns a body without </head> as it is", () => {
    expect(
      withHead("<head></HEAD><head></head>", headMeta("maps-embed-key", "k")),
    ).toBe(
      '<head><meta name="maps-embed-key" content="k"></HEAD><head></head>',
    );
    expect(
      withHead("<head></head>", headMeta("maps-embed-key", "$&$1$`")),
    ).toBe('<head><meta name="maps-embed-key" content="$&amp;$1$`"></head>');
    expect(
      withHead("<body>no head</body>", headMeta("maps-embed-key", "k")),
    ).toBe("<body>no head</body>");
  });

  it("returns a message page for an unknown session, a wrong scope, writing to the page and other paths", async () => {
    const t = setup();
    const unknown = await page(t);
    expect(unknown.status).toBe(404);
    expect(unknown.html).toContain("このセッションの記録はありません");
    expect(unknown.html).not.toBe(INDEX_HTML);
    await t.turn();
    expect(await page(t, `/sessions/${S}?scope=nope`)).toMatchObject({
      status: 400,
      html: expect.stringContaining("見る範囲の指定が正しくありません"),
    });
    const post = await page(t, `/sessions/${S}`, { method: "POST" });
    expect(post).toMatchObject({
      status: 405,
      html: expect.stringContaining("このページは見るだけです"),
    });
    expect(post.headers.get("allow")).toBe("GET");
    for (const path of ["/nope", "/index.html"]) {
      expect(await page(t, path)).toMatchObject({
        status: 404,
        html: expect.stringContaining("ページが見つかりません"),
      });
    }
  });

  it("does not return the page when authentication refuses, and adds the security headers to the refusal", async () => {
    const t = await seeded();
    const deny = refuse(() => new Response("{}", { status: 401 }));
    const r = await page(t, `/sessions/${S}`, {}, deny);
    expect(r.status).toBe(401);
    expect(r.html).not.toBe(INDEX_HTML);
    expect(cspOf(r.headers)).toContain("default-src 'none'");
  });
});

describe("root", () => {
  it("redirects / to the first session of the ⋯ sheet's list, or says there is none", async () => {
    const t = setup();
    expect(await page(t, "/")).toMatchObject({
      status: 404,
      html: expect.stringContaining("セッションの記録はありません"),
    });
    await t.agent.turn(
      {
        workspace: "o/old",
        ts: "2098-01-01T00:00:00.000Z",
      },
      "session_yyy8",
    );
    await t.agent.turn(
      {
        workspace: "o/other",
        ts: "2099-01-01T00:00:00.000Z",
      },
      "session_zzz9",
    );
    const r = await page(t, "/");
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/sessions/session_zzz9");
  });
});

describe("images", () => {
  it("returns an uploaded image with its content type and the page's headers, after authentication", async () => {
    const t = setup();
    await t.turn();
    const { image_id } = await t.upload(IMAGE_BYTES.webp, "image/webp");
    const res = await handleRequest(
      new Request(`${UI_ORIGIN}/images/${S}/${image_id}`),
      t.env(),
      allow,
      () => NOW,
    );
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(IMAGE_BYTES.webp);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe(
      "private, max-age=31536000, immutable",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const deny = refuse(() => new Response("{}", { status: 401 }));
    const denied = await handleRequest(
      new Request(`${UI_ORIGIN}/images/${S}/${image_id}`),
      t.env(),
      deny,
      () => NOW,
    );
    expect(denied.status).toBe(401);
    expect(denied.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 404 for an image that is not there or not an image_id, and 405 for a method other than GET", async () => {
    const t = setup();
    await t.turn();
    const { image_id } = await t.upload(IMAGE_BYTES.png, "image/png");
    const missing = await page(t, `/images/${S}/${"0".repeat(32)}`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect((await page(t, `/images/${S}/..%2Findex.html`)).status).toBe(404);
    expect((await page(t, `/images/session_other/${image_id}`)).status).toBe(
      404,
    );
    expect((await page(t, `/images/${image_id}`)).status).toBe(404);
    expect(
      (
        await page(t, `/images/${S}/${image_id}`, {
          method: "DELETE",
          headers: { origin: UI_ORIGIN },
        })
      ).status,
    ).toBe(405);
  });
});

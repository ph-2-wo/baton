import { createMiddleware } from "hono/factory";

// frame-src の https://www.google.com は、apps/ui/client/src/Map.tsx の Maps Embed API の iframe のため。
// 'unsafe-inline' は、mermaid の SVG の中の <style> と、Base UI・Embla が付ける style 属性のため。
// Hono の Secure Headers ミドルウェアは既定で SECURITY_HEADERS 以外のヘッダーも足すので使わず、SECURITY_HEADERS だけを付ける。
const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; frame-src https://www.google.com; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

// IMAGE_CACHE の immutable は、同じ image_id の画像が変わらないことを前提にする。
// image_id はアップロードの URL ごとに新しく振り、ImageBucket の create は同じ key に2回は保存しないので、変わらない。
// IMAGE_CACHE の private は、createUi に渡した auth の middleware を通ったレスポンスにだけ付けることを前提にする。
export const IMAGE_CACHE = "private, max-age=31536000, immutable";

// RELAY_CACHE に immutable を付けず max-age を 1 日にするのは、origin server が同じ URL の画像を書き換えうるため。
export const RELAY_CACHE = "private, max-age=86400";

export const securityHeaders = createMiddleware(async (c, next) => {
  await next();
  c.res = new Response(c.res.body, c.res);
  const cache = c.res.headers.get("cache-control");
  const keepCache =
    (cache === IMAGE_CACHE || cache === RELAY_CACHE) && c.res.status === 200;
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (k === "cache-control" && keepCache) {
      continue;
    }
    c.res.headers.set(k, v);
  }
});

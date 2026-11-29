// apps/api と apps/upload の IMAGE_UPLOAD_KEY には同じ secret を渡す。
// IMAGE_UPLOAD_KEY は、apps/ui の IMAGE_RELAY_KEY とは別の secret にする。
// type・size・expires は、signedText に入れるだけでなく、署名と一緒にクエリにも置く。
// signedText をリクエストの Content-Type・Content-Length から組み立てる形だと、どの値が食い違っても署名の不一致としか分からないため。
import { imageTypeOf, sessionSegment } from "./image";
import { IMAGE_ID_PATTERN, type ImageType } from "./model/limits";

// IMAGE_UPLOAD_KEY を変えるときは、UPLOAD_KEY_VERSION も上げる。
const UPLOAD_KEY_VERSION = "1";

export interface UploadGrant {
  sessionId: string;
  imageId: string;
  type: ImageType;
  size: number;
  // Unix 時間の秒。
  expires: number;
}

const encoder = new TextEncoder();

const toHex = (bytes: Uint8Array) =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^(?:[0-9a-f]{2})+$/u.test(hex)) {
    return undefined;
  }
  return Uint8Array.from(hex.match(/../gu) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
}

const uploadPath = (g: UploadGrant) =>
  `/${sessionSegment(g.sessionId)}/${g.imageId}`;

const signedText = (host: string, g: UploadGrant, version: string) =>
  [
    "PUT",
    host,
    uploadPath(g),
    String(g.expires),
    g.type,
    String(g.size),
    version,
  ].join("\n");

export function importUploadKey(
  secret: string | undefined,
): Promise<CryptoKey | undefined> {
  if (secret === undefined || secret === "") {
    return Promise.resolve(undefined);
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signUploadUrl(
  key: CryptoKey,
  origin: URL,
  g: UploadGrant,
): Promise<string> {
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(signedText(origin.host, g, UPLOAD_KEY_VERSION)),
  );
  const q = new URLSearchParams({
    type: g.type,
    size: String(g.size),
    expires: String(g.expires),
    v: UPLOAD_KEY_VERSION,
    sig: toHex(new Uint8Array(sig)),
  });
  return `${origin.origin}${uploadPath(g)}?${q.toString()}`;
}

export type UploadCheck =
  | { ok: true; grant: UploadGrant }
  | {
      ok: false;
      reason: "not_found" | "bad_signature" | "expired";
    };

const NOT_FOUND = { ok: false, reason: "not_found" } as const;
const BAD = { ok: false, reason: "bad_signature" } as const;

// shared/model/parse.ts の decodeSegment と同じ中身にする。
// apps/upload が zod を import しないよう、shared/model/parse.ts から import せずに置く。
function decodeSegment(raw: string): string | undefined {
  try {
    const s = decodeURIComponent(raw);
    return s.length > 0 ? s : undefined;
  } catch {
    return undefined;
  }
}

function readPath(pathname: string) {
  const m = /^\/([^/]+)\/([^/]+)$/u.exec(pathname);
  const sessionId = decodeSegment(m?.[1] ?? "");
  const imageId = m?.[2] ?? "";
  return sessionId === undefined || !IMAGE_ID_PATTERN.test(imageId)
    ? undefined
    : { sessionId, imageId };
}

function readQuery(q: URLSearchParams) {
  const type = imageTypeOf(q.get("type") ?? undefined);
  const size = Number(q.get("size"));
  const expires = Number(q.get("expires"));
  const sig = fromHex(q.get("sig") ?? "");
  const ok =
    type !== undefined &&
    Number.isSafeInteger(size) &&
    Number.isSafeInteger(expires) &&
    sig !== undefined &&
    q.get("v") === UPLOAD_KEY_VERSION;
  return ok ? { type, size, expires, sig } : undefined;
}

// nowSeconds は Unix 時間の秒。
export async function readUploadUrl(
  key: CryptoKey,
  url: URL,
  nowSeconds: number,
): Promise<UploadCheck> {
  const path = readPath(url.pathname);
  if (path === undefined) {
    return NOT_FOUND;
  }
  const query = readQuery(url.searchParams);
  if (query === undefined) {
    return BAD;
  }
  const { sig, ...signed } = query;
  const grant: UploadGrant = { ...path, ...signed };
  // 受けたパスを uploadPath(grant) と比べ、同じセッションでもパーセントエンコードの仕方が違う URL は通さない。
  const ok =
    uploadPath(grant) === url.pathname &&
    (await crypto.subtle.verify(
      "HMAC",
      key,
      sig,
      encoder.encode(signedText(url.host, grant, UPLOAD_KEY_VERSION)),
    ));
  if (!ok) {
    return BAD;
  }
  return grant.expires < nowSeconds
    ? { ok: false, reason: "expired" }
    : { ok: true, grant };
}

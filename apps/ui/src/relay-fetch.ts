// 画像の形式は、origin server の Content-Type ヘッダーではなく、body の先頭のバイトで確かめる。
import { parseExternalImageUrl, sniffImageType } from "../../../shared/image";
import {
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  RELAY_USER_AGENT,
  IMAGE_TYPES,
  type ImageType,
} from "../../../shared/model/limits";

export type Outbound = (url: string, init: RequestInit) => Promise<Response>;

export interface FetchedImage {
  bytes: Uint8Array<ArrayBuffer>;
  type: ImageType;
}

async function readLimited(
  res: Response,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > IMAGE_LIMITS.bytes || res.body === null) {
    await res.body?.cancel();
    return undefined;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const read: ReadableStreamReadResult<Uint8Array> = await reader.read();
    if (read.done) {
      break;
    }
    total += read.value.byteLength;
    if (total > IMAGE_LIMITS.bytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(read.value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

// ブラウザから受けたリクエストの credentials を origin server に渡さないよう、ヘッダーは新しく作る。
async function fetchHop(
  url: URL,
  outbound: Outbound,
  signal: AbortSignal,
): Promise<{ next: URL } | { image: FetchedImage } | undefined> {
  const res = await outbound(url.href, {
    method: "GET",
    redirect: "manual",
    signal,
    headers: {
      accept: IMAGE_TYPES.join(", "),
      "user-agent": RELAY_USER_AGENT,
    },
  });
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location");
    await res.body?.cancel();
    const next =
      location === null
        ? undefined
        : parseExternalImageUrl(new URL(location, url).href);
    return next === undefined ? undefined : { next };
  }
  if (!res.ok) {
    await res.body?.cancel();
    return undefined;
  }
  const bytes = await readLimited(res);
  const type =
    bytes === undefined ? undefined : sniffImageType(bytes.subarray(0, 16));
  return bytes === undefined || type === undefined
    ? undefined
    : { image: { bytes, type } };
}

// fetch にリダイレクトを追わせると、追った先の URL を parseExternalImageUrl で確かめられないので、1回ずつ追う。
// URL の query には API キーなどの secret が入りうるので、ログに残す URL はホスト名までにする。
export async function fetchExternalImage(
  url: URL,
  outbound: Outbound,
): Promise<FetchedImage | undefined> {
  const signal = AbortSignal.timeout(IMAGE_RELAY_LIMITS.timeoutMs);
  let current = url;
  try {
    for (let hop = 0; hop <= IMAGE_RELAY_LIMITS.redirects; hop += 1) {
      const result = await fetchHop(current, outbound, signal);
      if (result !== undefined && "image" in result) {
        return result.image;
      }
      if (result === undefined) {
        break;
      }
      current = result.next;
    }
    console.warn("image relay: not served", url.hostname, current.hostname);
  } catch (error) {
    // エラーの message には URL が入りうるので、error.name だけを残す。
    console.warn(
      "image relay: fetch failed",
      url.hostname,
      error instanceof Error ? error.name : "unknown",
    );
  }
  return undefined;
}

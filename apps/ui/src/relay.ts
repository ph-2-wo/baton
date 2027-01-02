// source_url を RELAY_PATH に書き換えるのは、headers.ts の CSP の img-src に 'self' と data: のほかを足さないため。
// RELAY_PATH のルートが fetch してよいのは、readRelayPath が署名を確かめて返した URL だけにする。
// 署名を確かめないと、任意の URL を fetch させられる。
import { parseExternalImageUrl } from "../../../shared/image";
import type { CardContent, Part } from "../../../shared/model/card";
import type {
  EarlierVersionsResponse,
  ScreenData,
} from "../../../shared/model/responses";

export const RELAY_PATH = "/images/relay/:signature/:encoded";

const UNSIGNED = "unsigned";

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

function toBase64Url(text: string): string {
  let binary = "";
  for (const b of encoder.encode(text)) {
    binary += String.fromCodePoint(b);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function fromBase64Url(encoded: string): string | undefined {
  if (!/^[\w-]+$/u.test(encoded)) {
    return undefined;
  }
  try {
    const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      Uint8Array.from(binary, (c) => c.codePointAt(0) ?? 0),
    );
  } catch {
    return undefined;
  }
}

export function importRelayKey(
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

async function relayPath(
  key: CryptoKey | undefined,
  url: string,
): Promise<string> {
  if (key === undefined) {
    console.warn("image relay: IMAGE_RELAY_KEY is not set");
  }
  const signature =
    key === undefined
      ? UNSIGNED
      : toHex(
          new Uint8Array(
            await crypto.subtle.sign("HMAC", key, encoder.encode(url)),
          ),
        );
  return `/images/relay/${signature}/${toBase64Url(url)}`;
}

export async function readRelayPath(
  key: CryptoKey | undefined,
  signature: string,
  encoded: string,
): Promise<URL | undefined> {
  const url = fromBase64Url(encoded);
  const sig = fromHex(signature);
  if (key === undefined || url === undefined || sig === undefined) {
    return undefined;
  }
  const signed = await crypto.subtle.verify(
    "HMAC",
    key,
    sig,
    encoder.encode(url),
  );
  return signed ? parseExternalImageUrl(url) : undefined;
}

// 署名と /images/relay/... のパスは、parseExternalImageUrl が new URL で正規化した href で作る。
// href は ASCII で、その長さは parseExternalImageUrl が上限までに収めているため。
const hrefOf = (url: string) => parseExternalImageUrl(url)?.href ?? url;

async function relayPart(
  key: CryptoKey | undefined,
  part: Part,
): Promise<Part> {
  if (part.part !== "image") {
    return part;
  }
  const images = await Promise.all(
    part.images.map(async (im) =>
      im.source_url === undefined
        ? im
        : { ...im, source_url: await relayPath(key, hrefOf(im.source_url)) },
    ),
  );
  return { ...part, images };
}

async function relayContent(
  key: CryptoKey | undefined,
  content: CardContent,
): Promise<CardContent> {
  return {
    ...content,
    parts: await Promise.all(content.parts.map((p) => relayPart(key, p))),
  };
}

async function relayCards<C extends { content?: CardContent }>(
  key: CryptoKey | undefined,
  cards: C[],
): Promise<C[]> {
  return Promise.all(
    cards.map(async (c) =>
      c.content === undefined
        ? c
        : { ...c, content: await relayContent(key, c.content) },
    ),
  );
}

export async function relayScreenData(
  key: CryptoKey | undefined,
  data: ScreenData,
): Promise<ScreenData> {
  return {
    ...data,
    actions: await Promise.all(
      data.actions.map(async (a) => ({
        ...a,
        cards: await relayCards(key, a.cards),
      })),
    ),
    requests: await Promise.all(
      data.requests.map(async (r) => ({
        ...r,
        cards: await relayCards(key, r.cards),
      })),
    ),
  };
}

export async function relayEarlierVersions(
  key: CryptoKey | undefined,
  { versions }: EarlierVersionsResponse,
): Promise<EarlierVersionsResponse> {
  return {
    versions: await Promise.all(
      versions.map(async (v) => ({
        ...v,
        cards: await relayCards(key, v.cards),
      })),
    ),
  };
}

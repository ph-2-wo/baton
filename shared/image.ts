import {
  IMAGE_RELAY_LIMITS,
  IMAGE_TYPES,
  type ImageType,
} from "./model/limits";

export interface StoredImage {
  readonly body: ReadableStream<Uint8Array>;
  readonly contentType: string;
}

type CreateResult = "created" | "exists";

// ImageBucket の実装は、key をただの文字列として扱い、パスとして解釈しない。
// 保存の途中の画像を、has と get に見せない。
export interface ImageBucket {
  // その key に画像がまだ無いときだけ保存し、"created" を返す。
  // 既にあれば、何も変えずに "exists" を返す。
  // 同じ key に同時に呼ばれても、"created" を返すのは多くても1つ。
  create(
    key: string,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<CreateResult>;
  has(key: string): Promise<boolean>;
  get(key: string): Promise<StoredImage | null>;
}

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) =>
  sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => Array.from(new TextEncoder().encode(s));

export function sniffImageType(bytes: Uint8Array): ImageType | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (
    startsWith(bytes, ascii("GIF87a")) ||
    startsWith(bytes, ascii("GIF89a"))
  ) {
    return "image/gif";
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return "image/webp";
  }
  return undefined;
}

export function imageTypeOf(
  contentType: string | undefined,
): ImageType | undefined {
  const t = contentType?.split(";", 1)[0]?.trim().toLowerCase();
  return IMAGE_TYPES.find((v) => v === t);
}

const INTERNAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan"];

// hostname は new URL が正規化した後の値で、127.1 や 0x7f.1 のような IPv4 アドレスは 127.0.0.1 になっている。
// なので、hostname の最後のラベルに英字が無ければ IP アドレスとみなす。
function isPublicHostName(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  const labels = host.split(".");
  const last = labels.at(-1) ?? "";
  return (
    !host.startsWith("[") &&
    // ラベルが 1 つのホスト名は、DNS の search list の domain を付けて内部ネットワークのホストに引かれうるので断る。
    labels.length >= 2 &&
    /[a-z]/u.test(last) &&
    INTERNAL_SUFFIXES.every((s) => !host.endsWith(s))
  );
}

// 長さを、書かれた文字列と、new URL が直した後の href の両方で見る。
// /images/relay/... のパスは href から作るので、ASCII でない文字をパーセントエンコードして長くなる分も、上限に収めるため。
export function parseExternalImageUrl(raw: string): URL | undefined {
  if (raw.length > IMAGE_RELAY_LIMITS.urlMax) {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  const ok =
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    url.href.length <= IMAGE_RELAY_LIMITS.urlMax &&
    isPublicHostName(url.hostname);
  return ok ? url : undefined;
}

// encodeURIComponent が残す ' もパーセントエンコードするのは、apps/upload の URL を curl に ' で囲んで渡すため。
export const sessionSegment = (sessionId: string) =>
  encodeURIComponent(sessionId).replaceAll("'", "%27");

// key に session_id を入れるので、登録の検査が登録するセッションの key だけを見れば、別のセッションがアップロードした画像はカードに載せられない。
export const imageKey = (sessionId: string, imageId: string) =>
  `${sessionSegment(sessionId)}/${imageId}`;

export function newImageId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

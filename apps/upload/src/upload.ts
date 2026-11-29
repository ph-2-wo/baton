// handleUpload の認可は、readUploadUrl による URL の署名の検証だけにし、クライアントの認証を足さない。
// handleUpload が使うのは UploadBindings だけにし、データベース・apps/api・apps/ui を呼ばない。
// handleUpload に、リダイレクト・Cookie の読み取り・CORS のヘッダーを足さない。
// handleUpload は、署名を含む URL を、console.warn などでログに書かない。
import {
  imageKey,
  sniffImageType,
  type ImageBucket,
} from "../../../shared/image";
import {
  importUploadKey,
  readUploadUrl,
  type UploadGrant,
} from "../../../shared/image-upload";
import { IMAGE_LIMITS } from "../../../shared/model/limits";

export interface UploadBindings {
  MEDIA: ImageBucket;
  IMAGE_UPLOAD_KEY?: string;
}

const reply = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });

const refuse = (status: number, error: string, message: string) =>
  reply(status, { ok: false, error, message });

const AGAIN = "Call image_upload_create again for a new URL.";

async function checkUrl(
  request: Request,
  env: UploadBindings,
  nowSeconds: number,
): Promise<Response | UploadGrant> {
  if (request.method !== "PUT") {
    return reply(
      405,
      {
        ok: false,
        error: "method_not_allowed",
        message: "Only PUT is accepted.",
      },
      { allow: "PUT" },
    );
  }
  const key = await importUploadKey(env.IMAGE_UPLOAD_KEY);
  if (key === undefined) {
    console.warn("image upload: IMAGE_UPLOAD_KEY is not set");
    return refuse(
      503,
      "not_configured",
      "Image upload is not set up on the server yet. Nothing was stored.",
    );
  }
  const check = await readUploadUrl(key, new URL(request.url), nowSeconds);
  if (check.ok) {
    return check.grant;
  }
  if (check.reason === "not_found") {
    return refuse(404, "route_not_found", "Not an upload URL.");
  }
  return check.reason === "expired"
    ? refuse(403, "expired", `The upload URL has expired. ${AGAIN}`)
    : refuse(
        403,
        "bad_signature",
        `The upload URL is not valid; send it exactly as image_upload_create returned it. ${AGAIN}`,
      );
}

// Transfer-Encoding: chunked のリクエストにも、handleUpload を呼ぶ HTTP サーバーが Content-Length ヘッダーを付ける。
// 付けないと、checkHeaders が、Content-Length ヘッダーの無いリクエストを size_mismatch で断る。
function checkHeaders(request: Request, g: UploadGrant): Response | undefined {
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim();
  if (type?.toLowerCase() !== g.type) {
    return refuse(
      400,
      "content_type_mismatch",
      `Send the header Content-Type: ${g.type}, the type given to image_upload_create.`,
    );
  }
  const length = Number(request.headers.get("content-length"));
  if (length !== g.size || g.size > IMAGE_LIMITS.bytes) {
    return refuse(
      400,
      "size_mismatch",
      `The body must be exactly ${g.size} bytes, the size given to image_upload_create. If the file is a different size, ${AGAIN}`,
    );
  }
  return undefined;
}

async function readBody(
  request: Request,
  g: UploadGrant,
): Promise<Response | ArrayBuffer> {
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== g.size) {
    return refuse(
      400,
      "size_mismatch",
      `The body must be exactly ${g.size} bytes. ${AGAIN}`,
    );
  }
  const sniffed = sniffImageType(
    new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16)),
  );
  return sniffed === g.type
    ? bytes
    : refuse(
        400,
        "not_an_image",
        `The bytes are ${sniffed ?? "not a supported image"}, not ${g.type}. ${AGAIN}`,
      );
}

export async function handleUpload(
  request: Request,
  env: UploadBindings,
  nowSeconds: number,
): Promise<Response> {
  const g = await checkUrl(request, env, nowSeconds);
  if (g instanceof Response) {
    return g;
  }
  const bad = checkHeaders(request, g);
  if (bad !== undefined) {
    return bad;
  }
  const bytes = await readBody(request, g);
  if (bytes instanceof Response) {
    return bytes;
  }
  const created = await env.MEDIA.create(
    imageKey(g.sessionId, g.imageId),
    new Uint8Array(bytes),
    g.type,
  );
  return created === "exists"
    ? refuse(
        409,
        "already_uploaded",
        `An image is already stored for this URL; an upload URL can be used once. ${AGAIN}`,
      )
    : reply(201, { ok: true, image_id: g.imageId });
}

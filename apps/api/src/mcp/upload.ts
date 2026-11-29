// imageUploadCreate は、返した image_id の画像がアップロード済みかを確かめない。
// 確かめるのは、登録の前に呼ぶ apps/api/src/images.ts の checkImages。
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { failure } from "../../../../shared/http";
import { newImageId } from "../../../../shared/image";
import {
  importUploadKey,
  signUploadUrl,
} from "../../../../shared/image-upload";
import {
  IMAGE_LIMITS,
  IMAGE_TYPES,
  IMAGE_UPLOAD_LIMITS,
} from "../../../../shared/model/limits";
import { NOT_OBJECT, strict } from "../../../../shared/model/validation";
import { sessionExists } from "../../../../shared/store/db";
import { mySession, parsed, type ToolContext } from "./args";
import { textResult } from "./results";

const SIZE = `size must be the size of the file in bytes, an integer from 1 to ${IMAGE_LIMITS.bytes}`;

const uploadSchema = strict(
  {
    content_type: z.enum(IMAGE_TYPES, {
      error: `content_type must be one of ${IMAGE_TYPES.join(", ")}`,
    }),
    size: z
      .number({ error: SIZE })
      .int({ error: SIZE })
      .min(1, { error: SIZE })
      .max(IMAGE_LIMITS.bytes, { error: SIZE }),
  },
  NOT_OBJECT,
);

const NOT_CONFIGURED: CallToolResult = {
  isError: true,
  content: [
    {
      type: "text",
      text: "not_configured: image upload is not set up on the server yet. Nothing was recorded.\nTell the user that uploaded images are unavailable for now. Meanwhile, use source_url for an image on the web, or describe the image in a text part.",
    },
  ],
};

// URL の hostname は IPv6 アドレスを [] で囲んで返すので、[::1] と書く。
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]"]);

function uploadOrigin(raw: string | undefined): URL | undefined {
  if (raw === undefined || raw === "") {
    return undefined;
  }
  try {
    const url = new URL(raw);
    const allowed =
      url.protocol === "https:" ||
      (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname));
    return allowed ? url : undefined;
  } catch {
    return undefined;
  }
}

export async function imageUploadCreate(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { content_type: type, size } = parsed(uploadSchema, input);
  const sessionId = mySession(ctx);
  if (!(await sessionExists(ctx.env.DB, sessionId))) {
    throw failure({ ok: false, error: "session_not_found" });
  }
  const key = await importUploadKey(ctx.env.IMAGE_UPLOAD_KEY);
  const origin = uploadOrigin(ctx.env.IMAGE_UPLOAD_URL);
  if (key === undefined || origin === undefined) {
    console.warn(
      "image upload: IMAGE_UPLOAD_KEY or IMAGE_UPLOAD_URL is not set",
    );
    return NOT_CONFIGURED;
  }
  const imageId = newImageId();
  const expiresMs =
    Date.parse(ctx.now()) + IMAGE_UPLOAD_LIMITS.ttlSeconds * 1000;
  const url = await signUploadUrl(key, origin, {
    sessionId,
    imageId,
    type,
    size,
    expires: Math.floor(expiresMs / 1000),
  });
  return textResult(
    [
      `image_id: ${imageId}`,
      `Upload the file once, before ${new Date(expiresMs).toISOString()} (${IMAGE_UPLOAD_LIMITS.ttlSeconds / 60} minutes), with:`,
      `curl -sS --fail-with-body -X PUT -H 'Content-Type: ${type}' --data-binary @<path of the file> '${url}'`,
      `The body must be exactly ${size} bytes of ${type}. A success prints {"ok":true,...}; on an error, call image_upload_create again for a new URL.`,
      `Then put the image_id in an image part of action_create or request_create in this session: {"image_id": "${imageId}"}.`,
      "",
    ].join("\n"),
  );
}

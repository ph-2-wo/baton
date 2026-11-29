import { describe, expect, it } from "vitest";
import { imageKey } from "../shared/image";
import {
  IMAGE_LIMITS,
  IMAGE_TYPES,
  IMAGE_UPLOAD_LIMITS,
} from "../shared/model/limits";
import { handleUpload } from "../apps/upload/src/upload";
import { IMAGE_BYTES, NOW, action } from "./helpers";
import { ME, UPLOAD_ENV, client } from "./mcp-client";

const NOW_SECONDS = Math.floor(Date.parse(NOW) / 1000);

async function ask(
  c: ReturnType<typeof client>,
  size: number = IMAGE_BYTES.png.length,
  type: (typeof IMAGE_TYPES)[number] = "image/png",
) {
  const r = await c.call("image_upload_create", {
    content_type: type,
    size,
  });
  expect(r.isError).toBe(false);
  const id = /^image_id: ([0-9a-f]{32})$/mu.exec(r.text)?.[1];
  const url = /'(https:\/\/upload\.example\.test\/[^']+)'/u.exec(r.text)?.[1];
  if (id === undefined || url === undefined) {
    throw new Error(`no image_id or url in: ${r.text}`);
  }
  return { id, url, text: r.text };
}

// handleUpload を直接呼ぶので、Content-Length ヘッダーをここで付ける。
// 直接呼ばないときは、curl か、handleUpload に Request を渡す HTTP サーバーが付ける。
async function put(
  c: ReturnType<typeof client>,
  url: string,
  bytes: Uint8Array<ArrayBuffer>,
  {
    type = "image/png",
    method = "PUT",
    now = NOW_SECONDS,
    key = UPLOAD_ENV.IMAGE_UPLOAD_KEY,
  } = {},
) {
  const res = await handleUpload(
    new Request(url, {
      method,
      headers: {
        "content-type": type,
        "content-length": String(bytes.length),
      },
      ...(method === "PUT" ? { body: bytes } : {}),
    }),
    { MEDIA: c.t.images.bucket, IMAGE_UPLOAD_KEY: key },
    now,
  );
  return {
    status: res.status,
    headers: res.headers,
    body: (await res.json()) as Record<string, unknown>,
  };
}

const imageCard = (imageId: string) => ({
  key: "pic",
  parts: [{ part: "image", images: [{ image_id: imageId }] }],
});

describe("image_upload_create and the upload URL", () => {
  it("stores the file in this session through the returned URL, and the image_id then registers in a card", async () => {
    const c = client();
    await c.turn();
    const { id, url, text } = await ask(c);
    expect(text).toContain(
      `curl -sS --fail-with-body -X PUT -H 'Content-Type: image/png' --data-binary @<path of the file> '${url}'`,
    );
    expect(await put(c, url, IMAGE_BYTES.png)).toMatchObject({
      status: 201,
      body: { ok: true, image_id: id },
    });
    expect(c.t.images.objects.get(imageKey(ME, id))).toEqual({
      bytes: IMAGE_BYTES.png,
      contentType: "image/png",
    });
    const r = await c.call(
      "action_create",
      action("a", { cards: [imageCard(id)] }),
    );
    expect(r).toMatchObject({ isError: false, text: "N1\nCards: pic*\n" });
  });

  it.each([
    ["image/png", IMAGE_BYTES.png],
    ["image/jpeg", IMAGE_BYTES.jpeg],
    ["image/webp", IMAGE_BYTES.webp],
    ["image/gif", IMAGE_BYTES.gif],
  ] as const)(
    "stores a %s file through the returned URL and reads it back with its type",
    async (type, bytes) => {
      const c = client();
      await c.turn();
      const { id, url } = await ask(c, bytes.length, type);
      expect(await put(c, url, bytes, { type })).toMatchObject({
        status: 201,
        body: { ok: true, image_id: id },
      });
      expect(c.t.images.objects.get(imageKey(ME, id))).toEqual({
        bytes,
        contentType: type,
      });
    },
  );

  it("covers every format the server accepts", () => {
    expect(IMAGE_TYPES.toSorted()).toEqual([
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
  });

  it("accepts a file of exactly the size limit, and does not give a URL for one byte more", async () => {
    const c = client();
    await c.turn();
    const bytes = new Uint8Array(IMAGE_LIMITS.bytes);
    bytes.set(IMAGE_BYTES.png);
    const { id, url } = await ask(c, IMAGE_LIMITS.bytes);
    expect(await put(c, url, bytes)).toMatchObject({
      status: 201,
      body: { ok: true, image_id: id },
    });
    expect(c.t.images.objects.get(imageKey(ME, id))?.bytes.length).toBe(
      IMAGE_LIMITS.bytes,
    );
    const over = await c.call("image_upload_create", {
      content_type: "image/png",
      size: IMAGE_LIMITS.bytes + 1,
    });
    expect(over.isError).toBe(true);
    expect(over.text).toContain("invalid_value (field: size)");
  });

  it("refuses an image_id before its file is uploaded, and one uploaded by another session", async () => {
    const c = client();
    await c.turn();
    const { id } = await ask(c);
    const before = await c.call(
      "action_create",
      action("a", { cards: [imageCard(id)] }),
    );
    expect(before.isError).toBe(true);
    expect(before.text).toContain(
      "invalid_value (field: cards[0].parts[0].images[0].image_id)",
    );

    const other = client(c.t, "cse_02def");
    await other.turn("cse_02def");
    const theirs = await ask(other);
    expect((await put(other, theirs.url, IMAGE_BYTES.png)).status).toBe(201);
    const r = await c.call(
      "action_create",
      action("b", { cards: [imageCard(theirs.id)] }),
    );
    expect(r.isError).toBe(true);
    expect(r.text).toContain("is not an image uploaded in this session");
  });

  it("stores only the first upload to a URL and keeps its bytes", async () => {
    const c = client();
    await c.turn();
    const size = IMAGE_BYTES.png.length;
    const { id, url } = await ask(c, size);
    expect((await put(c, url, IMAGE_BYTES.png)).status).toBe(201);
    const second = new Uint8Array(IMAGE_BYTES.png);
    second[size - 1] = 9;
    expect(await put(c, url, second)).toMatchObject({
      status: 409,
      body: { error: "already_uploaded" },
    });
    expect(c.t.images.objects.get(imageKey(ME, id))?.bytes).toEqual(
      IMAGE_BYTES.png,
    );
  });

  it("refuses a body whose Content-Type, size or bytes differ from what was asked, and stores nothing", async () => {
    const c = client();
    await c.turn();
    const { url } = await ask(c);
    expect(
      await put(c, url, IMAGE_BYTES.png, { type: "image/jpeg" }),
    ).toMatchObject({ status: 400, body: { error: "content_type_mismatch" } });
    const longer = new Uint8Array([...IMAGE_BYTES.png, 0]);
    expect(await put(c, url, longer)).toMatchObject({
      status: 400,
      body: { error: "size_mismatch" },
    });
    const notPng = new Uint8Array(IMAGE_BYTES.png.length);
    expect(await put(c, url, notPng)).toMatchObject({
      status: 400,
      body: { error: "not_an_image" },
    });
    expect(c.t.images.objects.size).toBe(0);
  });

  it("refuses a URL after it expires, a changed URL and a URL signed with another key", async () => {
    const c = client();
    await c.turn();
    const { url } = await ask(c);
    const expires = NOW_SECONDS + IMAGE_UPLOAD_LIMITS.ttlSeconds;
    expect(
      await put(c, url, IMAGE_BYTES.png, { now: expires + 1 }),
    ).toMatchObject({ status: 403, body: { error: "expired" } });
    const changed = [
      url.replace(`/${ME}/`, "/cse_02def/"),
      url.replace(/size=\d+/u, "size=12"),
      url.replace(/expires=\d+/u, `expires=${expires + 60}`),
      url.replace(/sig=([0-9a-f])/u, (_, h: string) =>
        h === "0" ? "sig=1" : "sig=0",
      ),
      url.replace("v=1", "v=2"),
    ];
    for (const u of changed) {
      expect({ u, ...(await put(c, u, IMAGE_BYTES.png)) }).toMatchObject({
        u,
        status: 403,
        body: { error: "bad_signature" },
      });
    }
    expect(
      await put(c, url, IMAGE_BYTES.png, { key: "another-key" }),
    ).toMatchObject({ status: 403, body: { error: "bad_signature" } });
    expect(c.t.images.objects.size).toBe(0);
  });

  it("accepts only PUT, answers without CORS or cookies, and is closed until the key is set", async () => {
    const c = client();
    await c.turn();
    const { url } = await ask(c);
    const get = await put(c, url, IMAGE_BYTES.png, { method: "GET" });
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("PUT");
    expect(await put(c, url, IMAGE_BYTES.png, { key: "" })).toMatchObject({
      status: 503,
      body: { error: "not_configured" },
    });
    const ok = await put(c, url, IMAGE_BYTES.png);
    expect(ok.status).toBe(201);
    expect(
      [...ok.headers.keys()].filter(
        (k) => k.startsWith("access-control-") || k === "set-cookie",
      ),
    ).toEqual([]);
    expect(
      (
        await put(
          c,
          "https://upload.example.test/not/an-image",
          IMAGE_BYTES.png,
        )
      ).status,
    ).toBe(404);
  });

  it("gives an upload URL for https and for http to 127.0.0.1 or [::1], and treats any other URL as not configured", async () => {
    const answer = async (url: string) => {
      const c = client(undefined, ME, { ...UPLOAD_ENV, IMAGE_UPLOAD_URL: url });
      await c.turn();
      return c.call("image_upload_create", {
        content_type: "image/png",
        size: 10,
      });
    };
    for (const url of [
      "https://upload.example.test",
      "http://127.0.0.1:8789",
      "http://[::1]:8789",
    ]) {
      const r = await answer(url);
      expect(r.isError).toBe(false);
      expect(r.text).toContain(`'${new URL(url).origin}/`);
    }
    for (const url of [
      "http://localhost:8789",
      "http://127.0.0.2:8789",
      "http://upload.example.test",
      "ftp://127.0.0.1",
    ]) {
      const r = await answer(url);
      expect(r.isError).toBe(true);
      expect(r.text).toMatch(/^not_configured: /u);
    }
  });

  it("says how to go on when the server has no upload key or URL, and refuses a session that has not started", async () => {
    for (const upload of [
      {},
      { IMAGE_UPLOAD_URL: UPLOAD_ENV.IMAGE_UPLOAD_URL },
      { IMAGE_UPLOAD_KEY: UPLOAD_ENV.IMAGE_UPLOAD_KEY },
    ]) {
      const c = client(undefined, ME, upload);
      await c.turn();
      const r = await c.call("image_upload_create", {
        content_type: "image/png",
        size: 10,
      });
      expect(r.isError).toBe(true);
      expect(r.text).toMatch(/^not_configured: /u);
      expect(r.text).toContain("use source_url");
    }
    const fresh = client();
    const r = await fresh.call("image_upload_create", {
      content_type: "image/png",
      size: 10,
    });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^session_not_found/u);
  });
});

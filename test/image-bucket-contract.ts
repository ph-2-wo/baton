import { beforeEach, describe, expect, it } from "vitest";
import type { ImageBucket, StoredImage } from "../shared/image";
import { IMAGE_BYTES } from "./helpers";

const read = async (image: StoredImage | null) =>
  image === null
    ? null
    : {
        bytes: new Uint8Array(await new Response(image.body).arrayBuffer()),
        contentType: image.contentType,
      };

// open が前のテストと同じ保存先を返す実装でも前のテストの画像と分かれるよう、テストごとに key の接頭辞を変える。
export function describeImageBucketContract(
  name: string,
  open: () => Promise<ImageBucket>,
) {
  describe(`ImageBucket on ${name}`, () => {
    let bucket: ImageBucket;
    let key: (suffix: string) => string;
    beforeEach(async () => {
      bucket = await open();
      const prefix = crypto.randomUUID();
      key = (suffix) => `${prefix}/${suffix}`;
    });

    it("stores an image for a new key and reads back its bytes and Content-Type", async () => {
      expect(await bucket.create(key("a"), IMAGE_BYTES.png, "image/png")).toBe(
        "created",
      );
      expect(await bucket.has(key("a"))).toBe(true);
      expect(await read(await bucket.get(key("a")))).toEqual({
        bytes: IMAGE_BYTES.png,
        contentType: "image/png",
      });
    });

    it("answers exists for a key that already has an image, and keeps the first image", async () => {
      await bucket.create(key("a"), IMAGE_BYTES.png, "image/png");
      expect(
        await bucket.create(key("a"), IMAGE_BYTES.jpeg, "image/jpeg"),
      ).toBe("exists");
      expect(await read(await bucket.get(key("a")))).toEqual({
        bytes: IMAGE_BYTES.png,
        contentType: "image/png",
      });
    });

    it("says a key with no image is absent and reads it as null", async () => {
      expect(await bucket.has(key("a"))).toBe(false);
      expect(await bucket.get(key("a"))).toBeNull();
    });

    it("treats keys that would name the same path as different keys", async () => {
      await bucket.create(key("s/x"), IMAGE_BYTES.png, "image/png");
      for (const other of ["s/./x", "s//x", "t/../s/x", "s%2Fx"]) {
        expect({ other, has: await bucket.has(key(other)) }).toEqual({
          other,
          has: false,
        });
      }
    });

    it("answers created to only one of the creates sent at the same time for a key, and keeps that image", async () => {
      const images = Array.from({ length: 10 }, (_, i) => {
        const bytes = new Uint8Array(IMAGE_BYTES.png);
        bytes[bytes.length - 1] = i;
        return bytes;
      });
      const results = await Promise.all(
        images.map((bytes) => bucket.create(key("a"), bytes, "image/png")),
      );
      expect(results.filter((r) => r === "created")).toHaveLength(1);
      expect(await read(await bucket.get(key("a")))).toEqual({
        bytes: images[results.indexOf("created")],
        contentType: "image/png",
      });
    });
  });
}

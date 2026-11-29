import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { fileNameOf, fsImageBucket } from "../local/fs-image-bucket";
import type { ImageBucket } from "../shared/image";
import { fakeBucket, IMAGE_BYTES } from "./helpers";
import { describeImageBucketContract } from "./image-bucket-contract";

const directories: string[] = [];
const newDirectory = async () => {
  const dir = await mkdtemp(join(tmpdir(), "images-"));
  directories.push(dir);
  return dir;
};
afterAll(async () => {
  await Promise.all(
    directories.map((d) => rm(d, { recursive: true, force: true })),
  );
});

describeImageBucketContract("the test fake", () =>
  Promise.resolve(fakeBucket().bucket),
);

describeImageBucketContract("files on disk", async (): Promise<ImageBucket> =>
  fsImageBucket(await newDirectory()),
);

describe("ImageBucket on files on disk", () => {
  it("names each stored file by the SHA-256 of its key, whatever the key is", async () => {
    const dir = await newDirectory();
    const bucket = fsImageBucket(dir);
    const keys = ["s/1", "../escape", "a/../../b", "x".repeat(300), "/abs"];
    for (const key of keys) {
      await bucket.create(key, IMAGE_BYTES.png, "image/png");
    }
    expect((await readdir(dir)).toSorted()).toEqual(
      keys.map(fileNameOf).toSorted(),
    );
  });

  it("leaves only the stored file after creates sent at the same time", async () => {
    const dir = await newDirectory();
    const bucket = fsImageBucket(dir);
    await Promise.all(
      Array.from({ length: 20 }, () =>
        bucket.create("s/1", IMAGE_BYTES.png, "image/png"),
      ),
    );
    expect(await readdir(dir)).toEqual([fileNameOf("s/1")]);
  });

  it("creates the directory when it does not exist yet", async () => {
    const dir = join(await newDirectory(), "nested", "images");
    expect(
      await fsImageBucket(dir).create("s/1", IMAGE_BYTES.png, "image/png"),
    ).toBe("created");
  });

  it("stores after a failed attempt to make the directory, once the directory can be made", async () => {
    const dir = join(await newDirectory(), "images");
    await writeFile(dir, "not a directory");
    const bucket = fsImageBucket(dir);
    await expect(
      bucket.create("s/1", IMAGE_BYTES.png, "image/png"),
    ).rejects.toThrow();
    await rm(dir);
    expect(await bucket.create("s/1", IMAGE_BYTES.png, "image/png")).toBe(
      "created",
    );
  });

  it("answers that nothing is stored when the directory does not exist, without making it", async () => {
    const dir = join(await newDirectory(), "images");
    const bucket = fsImageBucket(dir);
    expect(await bucket.has("s/1")).toBe(false);
    expect(await bucket.get("s/1")).toBeNull();
    await expect(readdir(dir)).rejects.toThrow();
  });

  it("refuses a Content-Type that is not one line of printable ASCII, and stores nothing", async () => {
    const dir = await newDirectory();
    const bucket = fsImageBucket(dir);
    await expect(
      bucket.create("s/1", IMAGE_BYTES.png, "image/png\nx"),
    ).rejects.toThrow("a Content-Type must be one line of printable ASCII");
    expect(await readdir(dir)).toEqual([]);
  });

  it("refuses to read a file stored without a Content-Type", async () => {
    const dir = await newDirectory();
    await writeFile(join(dir, fileNameOf("s/1")), IMAGE_BYTES.png);
    await expect(fsImageBucket(dir).get("s/1")).rejects.toThrow(
      "expected a Content-Type on a stored image",
    );
  });
});

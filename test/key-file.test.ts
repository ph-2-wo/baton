import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readOrCreateKey } from "../local/key-file";
import { createTempDirectories } from "./temp-directories";

const newDirectory = createTempDirectories();
const HEX_64 = /^[0-9a-f]{64}$/u;

describe("readOrCreateKey", () => {
  it("makes a key of 32 random bytes in hex when the file is not there", async () => {
    const path = join(await newDirectory(), "key");
    expect(await readOrCreateKey(path)).toMatch(HEX_64);
  });

  it("returns the same key on the next call", async () => {
    const path = join(await newDirectory(), "key");
    const first = await readOrCreateKey(path);
    expect(await readOrCreateKey(path)).toBe(first);
  });

  it("makes different keys in different files", async () => {
    const dir = await newDirectory();
    expect(await readOrCreateKey(join(dir, "a"))).not.toBe(
      await readOrCreateKey(join(dir, "b")),
    );
  });

  it("makes a file that only the owner can read and write", async () => {
    const path = join(await newDirectory(), "key");
    await readOrCreateKey(path);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });

  it("returns one key for calls at the same time and leaves only the key file", async () => {
    const dir = await newDirectory();
    const path = join(dir, "key");
    const keys = await Promise.all(
      Array.from({ length: 8 }, () => readOrCreateKey(path)),
    );
    expect(new Set(keys).size).toBe(1);
    expect((await readFile(path, "utf8")).trim()).toBe(keys[0]);
    expect(await readdir(dir)).toEqual(["key"]);
  });

  it.each(["", "\n", "not a key\n", "ABCDEF"])(
    "refuses the file holding %j and does not change it",
    async (content) => {
      const path = join(await newDirectory(), "key");
      await writeFile(path, content);
      await expect(readOrCreateKey(path)).rejects.toThrow(
        "does not hold a key",
      );
      expect(await readFile(path, "utf8")).toBe(content);
    },
  );

  it("rejects with the error of the file system when the directory is not there", async () => {
    const path = join(await newDirectory(), "missing", "key");
    await expect(readOrCreateKey(path)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

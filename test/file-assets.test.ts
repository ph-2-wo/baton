import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fileAssets } from "../local/file-assets";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
const newDirectory = async () => {
  const dir = await mkdtemp(join(tmpdir(), "assets-"));
  directories.push(dir);
  return dir;
};

describe("fileAssets", () => {
  it("returns the text of index.html in the directory", async () => {
    const dir = await newDirectory();
    await writeFile(join(dir, "index.html"), "<p>日本語</p>");
    expect(await fileAssets(dir).indexHtml()).toBe("<p>日本語</p>");
  });

  it("returns the new text after index.html is built again", async () => {
    const dir = await newDirectory();
    const assets = fileAssets(dir);
    await writeFile(join(dir, "index.html"), "old");
    await assets.indexHtml();
    await writeFile(join(dir, "index.html"), "new");
    expect(await assets.indexHtml()).toBe("new");
  });

  it("rejects with the error of the file system when index.html cannot be read for another reason", async () => {
    const dir = await newDirectory();
    await mkdir(join(dir, "index.html"));
    await expect(fileAssets(dir).indexHtml()).rejects.toMatchObject({
      code: "EISDIR",
    });
  });

  it("rejects, naming the directory, when index.html is not there", async () => {
    const dir = await newDirectory();
    await expect(fileAssets(dir).indexHtml()).rejects.toThrow(
      `index.html is not in ${dir}`,
    );
  });
});

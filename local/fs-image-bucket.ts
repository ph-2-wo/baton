import { createHash, randomUUID } from "node:crypto";
import {
  link,
  mkdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { ImageBucket, StoredImage } from "../shared/image";
import { hasCode } from "./errno";

const NEWLINE = 0x0a;

// Content-Type は保存するファイルの 1 行目に書くので、改行を含まない ASCII の印字可能文字だけにする。
const isContentType = (s: string) => /^[\u{20}-\u{7E}]+$/u.test(s);

// key をパスとして解釈しないよう、ファイル名は key の SHA-256 にする。
export const fileNameOf = (key: string) =>
  createHash("sha256").update(key, "utf8").digest("hex");

// temp を link(2) で path に付けるのは、link が、行き先が既にあれば EEXIST で失敗し、行き先を変えないため。
async function linkOnce(
  temp: string,
  path: string,
): Promise<"created" | "exists"> {
  try {
    await link(temp, path);
    return "created";
  } catch (e) {
    if (hasCode(e, "EEXIST")) {
      return "exists";
    }
    throw e;
  }
}

async function removeIfThere(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (e) {
    if (!hasCode(e, "ENOENT")) {
      throw e;
    }
  }
}

// writeOnce は、同時に呼ばれても "created" を多くても 1 つだけ返し、書き途中のファイルを path で読ませない。
async function writeOnce(
  dir: string,
  path: string,
  content: Uint8Array,
): Promise<"created" | "exists"> {
  const temp = join(dir, `.temp-${randomUUID()}`);
  try {
    await writeFile(temp, content, { flag: "wx" });
    return await linkOnce(temp, path);
  } finally {
    await removeIfThere(temp);
  }
}

async function readStored(path: string): Promise<StoredImage | null> {
  let file: Buffer;
  try {
    file = await readFile(path);
  } catch (e) {
    if (hasCode(e, "ENOENT")) {
      return null;
    }
    throw e;
  }
  const end = file.indexOf(NEWLINE);
  const contentType = file.subarray(0, Math.max(end, 0)).toString("latin1");
  if (end === -1 || !isContentType(contentType)) {
    throw new Error("expected a Content-Type on a stored image");
  }
  return {
    body: new Blob([new Uint8Array(file.subarray(end + 1))]).stream(),
    contentType,
  };
}

async function isStored(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (e) {
    if (hasCode(e, "ENOENT")) {
      return false;
    }
    throw e;
  }
}

export function fsImageBucket(dir: string): ImageBucket {
  const pathOf = (key: string) => join(dir, fileNameOf(key));
  return {
    async create(key, bytes, contentType) {
      if (!isContentType(contentType)) {
        throw new Error("a Content-Type must be one line of printable ASCII");
      }
      await mkdir(dir, { recursive: true });
      const head = Buffer.from(`${contentType}\n`);
      return writeOnce(dir, pathOf(key), Buffer.concat([head, bytes]));
    },
    has: (key) => isStored(pathOf(key)),
    get: (key) => readStored(pathOf(key)),
  };
}

import { randomBytes, randomUUID } from "node:crypto";
import { link, readFile, rm, writeFile } from "node:fs/promises";
import { hasCode } from "./errno";

const KEY = /^[0-9a-f]{64}$/u;

async function readKey(path: string): Promise<string | null> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if (hasCode(e, "ENOENT")) {
      return null;
    }
    throw e;
  }
  const key = text.trim();
  if (!KEY.test(key)) {
    throw new Error(
      `${path} does not hold a key written by this program; delete the file to make a new key`,
    );
  }
  return key;
}

// 一時ファイルに全部を書いてから link(2) で path に付けるので、同時に呼ばれても、途中の状態は読まれず、全員が同じ鍵を返す。
export async function readOrCreateKey(path: string): Promise<string> {
  const saved = await readKey(path);
  if (saved !== null) {
    return saved;
  }
  const key = randomBytes(32).toString("hex");
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, `${key}\n`, { flag: "wx", mode: 0o600 });
    await link(temp, path);
    return key;
  } catch (e) {
    if (!hasCode(e, "EEXIST")) {
      throw e;
    }
  } finally {
    await rm(temp, { force: true });
  }
  const winner = await readKey(path);
  if (winner === null) {
    throw new Error(`${path} disappeared while it was being created`);
  }
  return winner;
}

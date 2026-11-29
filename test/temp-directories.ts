// createTempDirectories は afterEach を登録するので、テストファイルの最上位で呼ぶ。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";

export function createTempDirectories() {
  const directories: string[] = [];
  afterEach(async () => {
    await Promise.all(
      directories.splice(0).map((d) => rm(d, { recursive: true, force: true })),
    );
  });
  return async () => {
    const dir = await mkdtemp(join(tmpdir(), "local-"));
    directories.push(dir);
    return dir;
  };
}

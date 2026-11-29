// build し直した index.html を起動し直さずに返せるよう、indexHtml は呼ばれるたびに読む。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Assets } from "../apps/ui/src/bindings";
import { hasCode } from "./errno";

export const fileAssets = (dir: string): Assets => ({
  indexHtml: async () => {
    try {
      return await readFile(join(dir, "index.html"), "utf8");
    } catch (cause) {
      if (hasCode(cause, "ENOENT")) {
        throw new Error(`index.html is not in ${dir}`, { cause });
      }
      throw cause;
    }
  },
});

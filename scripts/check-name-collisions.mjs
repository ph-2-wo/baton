import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { findNameCollisions } from "./name-collisions.mjs";

const listed = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
const files = listed.split("\0").filter((f) => f !== "" && existsSync(f));

const collisions = findNameCollisions(files);
for (const group of collisions) {
  console.error(`拡張子と大文字小文字を除くと同じ名前: ${group.join(", ")}`);
}
if (collisions.length > 0) {
  process.exitCode = 1;
}

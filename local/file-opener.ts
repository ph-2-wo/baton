import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { posix, win32 } from "node:path";
import type { FileOpenWay, OpenerOs } from "../shared/file-path";
import type { FileOpener } from "../apps/ui/src/bindings";
import { hasCode } from "./errno";

export interface OpenCommand {
  command: string;
  args: string[];
  // true のときは、Node.js が args を引用符で包まずに、そのまま command line に並べる。
  verbatim: boolean;
}

const OSES: Partial<Record<NodeJS.Platform, OpenerOs>> = {
  darwin: "mac",
  win32: "windows",
  linux: "linux",
};

// Windows の explorer は、/select, の後ろのパスを引用符で包んだ形で読む。
// Node.js の既定の引用は "/select,C:\a b" と全体を包むので、verbatim にして引用符を自分で付ける。
// Windows のパスには " が入らないので、引用符で包めば区切りが崩れない。
export function openCommand(
  os: OpenerOs,
  how: FileOpenWay,
  target: { path: string; directory: boolean },
): OpenCommand {
  switch (os) {
    case "mac":
      return {
        command: "open",
        args: how === "reveal" ? ["-R", target.path] : [target.path],
        verbatim: false,
      };
    case "windows": {
      const path = win32.normalize(target.path);
      return {
        command: "explorer.exe",
        args: [how === "reveal" ? `/select,"${path}"` : `"${path}"`],
        verbatim: true,
      };
    }
    case "linux":
      return {
        command: "xdg-open",
        args: [
          how === "reveal" && !target.directory
            ? posix.dirname(target.path)
            : target.path,
        ],
        verbatim: false,
      };
  }
}

const isAbsoluteOn = (os: OpenerOs, path: string) =>
  os === "windows"
    ? /^[A-Za-z]:[\\/]/u.test(path) && !path.includes('"')
    : posix.isAbsolute(path);

// mac の open は、.app のように名前に拡張子のあるディレクトリを、Finder で開かずに起動することがある。
const launchesOnOpen = (os: OpenerOs, path: string, directory: boolean) =>
  !directory || (os === "mac" && posix.extname(path) !== "");

export type Launch = (c: OpenCommand) => Promise<void>;

const launchDetached: Launch = (c) =>
  new Promise((resolve, reject) => {
    const child = spawn(c.command, c.args, {
      detached: true,
      stdio: "ignore",
      windowsVerbatimArguments: c.verbatim,
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });

export function localFileOpener(
  platform: NodeJS.Platform,
  launch: Launch = launchDetached,
): FileOpener | undefined {
  const os = OSES[platform];
  if (os === undefined) {
    return undefined;
  }
  return {
    os,
    async open(path, how) {
      if (!isAbsoluteOn(os, path)) {
        return "missing";
      }
      let directory: boolean;
      try {
        directory = (await stat(path)).isDirectory();
      } catch (e) {
        if (hasCode(e, "ENOENT") || hasCode(e, "ENOTDIR")) {
          return "missing";
        }
        console.error("file opener: cannot read", path, e);
        return "failed";
      }
      const way =
        how === "open" && launchesOnOpen(os, path, directory) ? "reveal" : how;
      try {
        await launch(openCommand(os, way, { path, directory }));
      } catch (e) {
        console.error("file opener: cannot start", e);
        return "failed";
      }
      return way;
    },
  };
}

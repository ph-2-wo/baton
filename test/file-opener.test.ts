import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  localFileOpener,
  openCommand,
  type OpenCommand,
} from "../local/file-opener";
import { createTempDirectories } from "./temp-directories";

const newDirectory = createTempDirectories();

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeLauncher() {
  const launched: OpenCommand[] = [];
  return {
    launched,
    launch: (c: OpenCommand) => {
      launched.push(c);
      return Promise.resolve();
    },
  };
}

describe("openCommand", () => {
  const file = { path: "/Users/a/b c.ts", directory: false };
  it.each([
    ["mac", "reveal", file, "open", ["-R", "/Users/a/b c.ts"]],
    ["mac", "open", file, "open", ["/Users/a/b c.ts"]],
    ["linux", "reveal", file, "xdg-open", ["/Users/a"]],
    [
      "linux",
      "reveal",
      { path: "/Users/a", directory: true },
      "xdg-open",
      ["/Users/a"],
    ],
    ["linux", "open", file, "xdg-open", ["/Users/a/b c.ts"]],
  ] as const)(
    "%s %s runs the command without a shell",
    (os, how, target, command, args) => {
      expect(openCommand(os, how, target)).toEqual({
        command,
        args,
        verbatim: false,
      });
    },
  );

  it("quotes the path for explorer on Windows, with backslashes", () => {
    const target = { path: "C:/Users/a b/c.ts", directory: false };
    expect(openCommand("windows", "reveal", target)).toEqual({
      command: "explorer.exe",
      args: [String.raw`/select,"C:\Users\a b\c.ts"`],
      verbatim: true,
    });
    expect(openCommand("windows", "open", target)).toEqual({
      command: "explorer.exe",
      args: [String.raw`"C:\Users\a b\c.ts"`],
      verbatim: true,
    });
  });
});

describe("localFileOpener", () => {
  it("has no opener on an OS it does not know", () => {
    expect(localFileOpener("freebsd")).toBeUndefined();
  });

  it("names the OS of the platform", () => {
    expect(
      ["darwin", "win32", "linux"].map(
        (p) => localFileOpener(p as NodeJS.Platform)?.os,
      ),
    ).toEqual(["mac", "windows", "linux"]);
  });

  it("opens a file and a directory that exist", async () => {
    const root = await newDirectory();
    const dir = join(root, "src");
    await mkdir(dir);
    await writeFile(join(dir, "a.ts"), "");
    const fake = fakeLauncher();
    const opener = localFileOpener("linux", fake.launch);
    expect(await opener?.open(join(dir, "a.ts"), "reveal")).toBe("reveal");
    expect(await opener?.open(dir, "reveal")).toBe("reveal");
    expect(fake.launched.map((c) => c.args)).toEqual([[dir], [dir]]);
  });

  it("shows a file in its folder instead of opening it with the default app", async () => {
    const root = await newDirectory();
    const file = join(root, "run.sh");
    await writeFile(file, "");
    const fake = fakeLauncher();
    const opener = localFileOpener("darwin", fake.launch);
    expect(await opener?.open(file, "open")).toBe("reveal");
    expect(fake.launched).toEqual([
      { command: "open", args: ["-R", file], verbatim: false },
    ]);
  });

  it("on mac, shows a directory with an extension, like an app bundle, instead of opening it", async () => {
    const root = await newDirectory();
    const bundle = join(root, "x.app");
    const plain = join(root, "src");
    await mkdir(bundle);
    await mkdir(plain);
    const fake = fakeLauncher();
    const opener = localFileOpener("darwin", fake.launch);
    expect(await opener?.open(bundle, "open")).toBe("reveal");
    expect(await opener?.open(plain, "open")).toBe("open");
    expect(fake.launched.map((c) => c.args)).toEqual([["-R", bundle], [plain]]);
  });

  it("opens nothing for a path that is missing, relative, or for another OS", async () => {
    const root = await newDirectory();
    const fake = fakeLauncher();
    const opener = localFileOpener("linux", fake.launch);
    for (const path of [
      join(root, "missing.ts"),
      "package.json",
      String.raw`C:\a.ts`,
    ]) {
      expect(await opener?.open(path, "open")).toBe("missing");
    }
    expect(fake.launched).toEqual([]);
  });

  it("answers failed when the command cannot start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {
      // 起動の失敗を残す console.error を、テストの出力に出さない。
    });
    const root = await newDirectory();
    const file = join(root, "a.ts");
    await writeFile(file, "");
    const opener = localFileOpener("linux", () =>
      Promise.reject(
        Object.assign(new Error("spawn xdg-open ENOENT"), { code: "ENOENT" }),
      ),
    );
    expect(await opener?.open(file, "reveal")).toBe("failed");
  });
});

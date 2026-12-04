import { describe, expect, it } from "vitest";
import { editorUrl, fileUrl } from "../apps/ui/client/src/fileOpening";

describe("editorUrl", () => {
  it.each([
    [
      "vscode",
      { path: "/Users/a/b.ts", line: 12, column: 3 },
      "vscode://file/Users/a/b.ts:12:3",
    ],
    ["vscode", { path: "/Users/a/b.ts" }, "vscode://file/Users/a/b.ts"],
    [
      "cursor",
      { path: String.raw`C:\Users\a b\c.ts`, line: 7 },
      "cursor://file/C:/Users/a%20b/c.ts:7",
    ],
    [
      "vscode",
      { path: "/Users/a/あ#1.ts", line: 2 },
      "vscode://file/Users/a/%E3%81%82%231.ts:2",
    ],
  ] as const)("opens the file in %s at the line", (editor, file, expected) => {
    expect(editorUrl(editor, file)).toBe(expected);
  });
});

describe("fileUrl", () => {
  it("writes a POSIX path and a Windows path as file URLs", () => {
    expect(fileUrl({ path: "/Users/a b/c.ts", line: 3 })).toBe(
      "file:///Users/a%20b/c.ts",
    );
    expect(fileUrl({ path: String.raw`C:\a\b.ts` })).toBe("file:///C:/a/b.ts");
  });
});

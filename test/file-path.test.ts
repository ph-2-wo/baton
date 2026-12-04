import { describe, expect, it } from "vitest";
import { filePathsIn, parseFileHref } from "../shared/file-path";

describe("parseFileHref", () => {
  it.each([
    ["/Users/a/b.ts", { path: "/Users/a/b.ts" }],
    ["/Users/a/b.ts:12", { path: "/Users/a/b.ts", line: 12 }],
    ["/Users/a/b.ts:12:3", { path: "/Users/a/b.ts", line: 12, column: 3 }],
    ["/Users/a/b.ts#L12", { path: "/Users/a/b.ts", line: 12 }],
    ["/Users/a/b.ts#L5-L9", { path: "/Users/a/b.ts", line: 5 }],
    ["/Users/a/b.ts#L5C2", { path: "/Users/a/b.ts", line: 5, column: 2 }],
    ["file:///Users/a/b.ts", { path: "/Users/a/b.ts" }],
    ["file:///Users/a/b.ts#L7", { path: "/Users/a/b.ts", line: 7 }],
    ["file://localhost/etc/hosts", { path: "/etc/hosts" }],
    ["file:///C:/Users/a.ts", { path: "C:/Users/a.ts" }],
    [String.raw`C:\Users\a.ts:7`, { path: String.raw`C:\Users\a.ts`, line: 7 }],
    ["/Users/a%20b/%E3%81%82.ts", { path: "/Users/a b/あ.ts" }],
    ["/Users/a b/あ.ts", { path: "/Users/a b/あ.ts" }],
    ["/tmp/100%.txt", { path: "/tmp/100%.txt" }],
  ])("reads %s as a file", (href, expected) => {
    expect(parseFileHref(href)).toEqual({
      line: undefined,
      column: undefined,
      ...expected,
    });
  });

  it.each([
    "https://example.com/a.ts",
    "mailto:a@example.com",
    "relative/a.ts",
    "./a.ts",
    "#L3",
    "/",
    "//example.com/a.ts",
    "file://server/share/a.ts",
    "/a%00b.ts",
  ])("does not read %s as a file", (href) => {
    expect(parseFileHref(href)).toBeUndefined();
  });
});

describe("filePathsIn", () => {
  it("returns the absolute paths of the links and the link reference definitions, and nothing from code or other URLs", () => {
    const body = [
      "見る所は [a.ts](/x/a.ts:3) と [b][r]。",
      "`/x/c.ts` と https://example.com と [d](d.ts)。",
      "",
      "[r]: file:///x/b.ts",
    ].join("\n");
    expect(filePathsIn(body)).toEqual(["/x/a.ts", "/x/b.ts"]);
  });
});

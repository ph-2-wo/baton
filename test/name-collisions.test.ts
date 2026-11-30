import { describe, expect, it } from "vitest";
import { findNameCollisions } from "../scripts/name-collisions.mjs";

describe("名前の重なりの検査", () => {
  it("同じディレクトリで、拡張子と大文字小文字だけが違うファイルを、組にして返す", () => {
    expect(
      findNameCollisions(["src/Glossary.tsx", "src/glossary.ts", "src/a.ts"]),
    ).toEqual([["src/Glossary.tsx", "src/glossary.ts"]]);
  });

  it.each([
    ["大文字小文字だけが違う", ["src/Map.ts", "src/map.ts"]],
    ["拡張子だけが違う", ["src/map.ts", "src/map.css"]],
    ["3つが重なる", ["src/Map.tsx", "src/map.ts", "src/MAP.css"]],
  ])("%s", (_name, files) => {
    expect(findNameCollisions(files)).toEqual([files.toSorted()]);
  });

  it("重なりが複数あれば、すべて返す", () => {
    expect(
      findNameCollisions([
        "b/Quantity.tsx",
        "b/quantity.ts",
        "a/Sidebar.tsx",
        "a/sidebar.ts",
      ]),
    ).toEqual([
      ["a/Sidebar.tsx", "a/sidebar.ts"],
      ["b/Quantity.tsx", "b/quantity.ts"],
    ]);
  });

  it.each([
    ["別のディレクトリの同じ名前", ["a/map.ts", "b/Map.tsx"]],
    ["途中の拡張子が違う名前", ["src/map.ts", "src/map.test.ts"]],
    ["名前が違うファイル", ["src/Map.tsx", "src/mapUrls.ts"]],
    ["同じパスの重複", ["src/map.ts", "src/map.ts"]],
    ["ファイルが無い", []],
  ])("重ならない: %s", (_name, files) => {
    expect(findNameCollisions(files)).toEqual([]);
  });
});

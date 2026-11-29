// public/ の PNG は、apps/ui/client/icon.svg を変えたら npm run build:icon で作り直す。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const client = new URL("../apps/ui/client/", import.meta.url);
const html = readFileSync(new URL("index.html", client), "utf8");

// 幅と高さを 16 と 20 バイト目から読めるのは、PNG では 8 バイトの署名の後の最初の chunk が IHDR と決まっているため。
const pngSize = (path: string) => {
  const buf = readFileSync(new URL(`public${path}`, client));
  return {
    signature: buf.subarray(0, 8).toString("hex"),
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
};
const PNG_SIGNATURE = "89504e470d0a1a0a";

describe("アイコン", () => {
  it("iOS のホーム画面のアイコンは、/apple-touch-icon.png の 180x180 の PNG", () => {
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(pngSize("/apple-touch-icon.png")).toEqual({
      signature: PNG_SIGNATURE,
      width: 180,
      height: 180,
    });
  });

  it("タブの favicon は、/favicon.png の 64x64 の PNG", () => {
    expect(html).toContain(
      '<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />',
    );
    expect(pngSize("/favicon.png")).toEqual({
      signature: PNG_SIGNATURE,
      width: 64,
      height: 64,
    });
  });
});

// parseExternalImageUrl を、それを呼ぶ関数を通さずに直接試すのは、入力と結果を it.each の表で並べるのが自然なため。
import { describe, expect, it } from "vitest";
import { parseExternalImageUrl } from "../shared/image";
import { IMAGE_RELAY_LIMITS } from "../shared/model/limits";

describe("parseExternalImageUrl", () => {
  it.each([
    "https://img.example.test/a.png",
    "https://img.example.test/a.png?x=1&y=2#top",
    "https://IMG.Example.test./a",
    "https://xn--eckwd4c7c.example/あ.png",
    "https://a.b/",
  ])("accepts %s", (url) => {
    expect(parseExternalImageUrl(url)).toBeInstanceOf(URL);
  });

  it.each([
    ["http", "http://img.example.test/a.png"],
    ["another scheme", "ftp://img.example.test/a.png"],
    ["data URL", "data:image/png;base64,AAAA"],
    ["not a URL", "img.example.test/a.png"],
    ["a port", "https://img.example.test:8443/a.png"],
    ["a login", "https://user:pw@img.example.test/a.png"],
    ["an IPv4 address", "https://93.184.216.34/a.png"],
    ["an IPv4 address in another notation", "https://0x7f.1/a.png"],
    ["an IPv4 address as one number", "https://2130706433/a.png"],
    ["an IPv6 address", "https://[2001:db8::1]/a.png"],
    ["a mapped IPv6 address", "https://[::ffff:127.0.0.1]/a.png"],
    ["a single label", "https://localhost/a.png"],
    ["a name under .localhost", "https://app.localhost/a.png"],
    ["a name under .internal", "https://db.internal/a.png"],
    ["a name under .local", "https://printer.local/a.png"],
    [
      "a URL that is over the length limit once its characters are escaped",
      `https://img.example.test/${"あ".repeat(IMAGE_RELAY_LIMITS.urlMax / 4)}`,
    ],
    [
      "a URL over the length limit",
      `https://img.example.test/${"a".repeat(IMAGE_RELAY_LIMITS.urlMax)}`,
    ],
  ])("rejects %s", (_name, url) => {
    expect(parseExternalImageUrl(url)).toBeUndefined();
  });
});

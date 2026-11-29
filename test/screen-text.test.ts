// index.html と manifest.webmanifest は辞書（shared/screen-text）を引けず値を書き写しているので、辞書と一緒に変える。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createScreenText, LANG } from "../shared/screen-text";
import { ja } from "../shared/screen-text/ja";
import { renderMessage } from "../apps/ui/src/message";

const client = new URL("../apps/ui/client/", import.meta.url);
const html = readFileSync(new URL("index.html", client), "utf8");
const manifest: unknown = JSON.parse(
  readFileSync(new URL("public/manifest.webmanifest", client), "utf8"),
);

describe("画面の文字の辞書と静的なファイル", () => {
  it("index.html の lang は、辞書の言語と同じ", () => {
    expect(html).toContain(`<html lang="${LANG}">`);
  });

  it("index.html の title は、辞書のアプリ名と同じ", () => {
    expect(html).toContain(`<title>${ja.app.name}</title>`);
  });

  it("manifest.webmanifest の name と short_name は、辞書のアプリ名と同じ", () => {
    expect(manifest).toMatchObject({
      name: ja.app.name,
      short_name: ja.app.name,
    });
  });

  it("サーバーが返す案内ページの lang と title は、辞書と同じ", () => {
    const page = renderMessage("x");
    expect(page).toContain(`<html lang="${LANG}">`);
    expect(page).toContain(`<title>${ja.app.name}</title>`);
  });
});

describe("アイコンの読み上げの名前", () => {
  const t = createScreenText().getFixedT(LANG);

  it("tone の印と同じアイコンは、tone と同じ名前で読み上げる", () => {
    expect(t("icon.triangle-alert")).toBe(ja.tone.problem);
    expect(t("icon.star")).toBe(ja.tone.key);
    expect(t("icon.circle-check")).toBe(ja.tone.ok);
    expect(t("icon.circle-question-mark")).toBe(ja.tone.unknown);
  });
});

// renderMessage が返すページは apps/ui/client を読み込まないので、HTML を文字列で組み立てる。
// renderMessage の HTML に値を足すときは、escapeHtml を通してから入れる。
// 日本語の書体を変えるときは、apps/ui/client/src/styles.css も同じに変える。
import { LANG, text } from "./text";

const escapeHtml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function renderMessage(message: string): string {
  return `<!doctype html>
<html lang="${LANG}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(text("app.name"))}</title>
<style>
:root{--bg:#f2f3ef;--muted:#5f6964}
@media (prefers-color-scheme: dark){:root{--bg:#111513;--muted:#9aa49f;color-scheme:dark}}
body{background:var(--bg);font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;margin:0;padding-top:calc(env(safe-area-inset-top,0px) + 28px)}
:lang(ja) body{font-family:"Hiragino Sans","Noto Sans JP",system-ui,sans-serif}
.message{margin:16px;color:var(--muted)}
</style>
</head>
<body>
<p class="message">${escapeHtml(message)}</p>
</body>
</html>`;
}

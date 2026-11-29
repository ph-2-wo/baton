// apps/ui/client/icon.svg を変えたら、npm run build:icon を実行して PNG を作り直す。
// 書き出す PNG のファイル名を変えるときは、apps/ui/client/index.html の link の href も変える。
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const dir = new URL("../apps/ui/client/", import.meta.url);
const svg = readFileSync(new URL("icon.svg", dir));
const png = (size) =>
  sharp(svg, { density: (72 * size) / 180 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();

const touch = await png(180);
const favicon = await png(64);
writeFileSync(new URL("public/apple-touch-icon.png", dir), touch);
writeFileSync(new URL("public/favicon.png", dir), favicon);
console.log(
  `apple-touch-icon.png ${touch.length} bytes, favicon.png ${favicon.length} bytes`,
);

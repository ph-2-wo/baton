import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import type { BrowserContextOptions } from "playwright";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// /__slow-image は、要素の高さを測った後にその中の画像の読み込みが終わる順を、test/browser/card-reveal-grow.test.tsx で作るため。
// no-store でも同じ URL の画像は list of available images から使われるので、テストごとに w・h・ms のほかのクエリを足す。
const slowImage = (): Plugin => ({
  name: "slow-image",
  configureServer(server) {
    server.middlewares.use("/__slow-image", (req, res) => {
      const q = new URL(req.url ?? "", "http://localhost").searchParams;
      const [w, h, ms] = ["w", "h", "ms"].map((k) => Number(q.get(k)));
      setTimeout(() => {
        res.setHeader("content-type", "image/svg+xml");
        res.setHeader("cache-control", "no-store");
        res.end(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}"><rect width="100%" height="100%" fill="#8ab"/></svg>`,
        );
      }, ms);
    });
  },
});

const browserProject = (
  name: string,
  files: { include: string[]; exclude?: string[] },
  contextOptions: BrowserContextOptions,
) => ({
  plugins: [react(), slowImage()],
  test: {
    name,
    ...files,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        // PhotoSwipe と styles.css の .sheet の開閉の animation は、テストファイルを並列に実行すると終わらないことがあり、開閉を待つテストが落ちる。
        contextOptions: { reducedMotion: "reduce", ...contextOptions },
      }),
      instances: [{ browser: "chromium" as const }],
    },
  },
});

const COARSE_FILES = "test/browser/**/*.coarse.test.tsx";

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: "node", include: ["test/*.test.ts"] },
      },
      browserProject(
        "browser",
        { include: ["test/browser/**/*.test.tsx"], exclude: [COARSE_FILES] },
        {},
      ),
      // hasTouch が true の context では、(pointer: coarse) に当たり、(pointer: fine) に当たらない。
      browserProject(
        "browser-coarse",
        { include: [COARSE_FILES] },
        {
          hasTouch: true,
        },
      ),
    ],
  },
});

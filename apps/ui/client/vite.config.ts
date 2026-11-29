import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("."),
  base: "/",
  publicDir: here("public"),
  plugins: [react()],
  build: {
    outDir: here("../dist"),
    emptyOutDir: true,
    // mermaid は図があるときだけ読む別の chunk で、大きいのは承知している。
    chunkSizeWarningLimit: 4000,
  },
});

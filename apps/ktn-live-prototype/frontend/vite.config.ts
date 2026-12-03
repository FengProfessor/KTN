import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const ktnAssetsDir = path.resolve(rootDir, "../../../assets");
const ktnGameAssetsDir = path.resolve(rootDir, "../../ktn-web-v2/src/features/games/assets");
const ktnWebV2SrcDir = path.resolve(rootDir, "../../ktn-web-v2/src");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": ktnWebV2SrcDir,
      "@ktn-assets": ktnAssetsDir,
      "@ktn-game-assets": ktnGameAssetsDir,
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    fs: {
      allow: [rootDir, ktnAssetsDir, ktnGameAssetsDir, ktnWebV2SrcDir],
    },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://127.0.0.1:8000",
        ws: true,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
  },
});

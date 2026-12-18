import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        serviceWorker: resolve(__dirname, "src/background/serviceWorker.ts"),
        contentScript: resolve(__dirname, "src/content/contentScript.ts"),
        leetcodeBridge: resolve(__dirname, "src/content/leetcodeBridge.ts"),
        popup: resolve(__dirname, "src/popup/popup.html"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "serviceWorker") return "background.js";
          if (chunkInfo.name === "contentScript") return "content.js";
          if (chunkInfo.name === "leetcodeBridge") return "leetcodeBridge.js";
          return "assets/[name].js";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});

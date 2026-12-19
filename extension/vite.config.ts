import { copyFileSync, existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

function selectManifestPlugin(mode: string) {
  return {
    name: "foresight-select-manifest",
    closeBundle() {
      const distDir = resolve(__dirname, "dist");
      const srcManifest = resolve(
        __dirname,
        "public",
        mode === "production" ? "manifest.prod.json" : "manifest.dev.json"
      );
      if (existsSync(srcManifest)) {
        copyFileSync(srcManifest, resolve(distDir, "manifest.json"));
      }
      // Remove template variants from dist so only the active manifest.json ships.
      for (const extra of ["manifest.dev.json", "manifest.prod.json"]) {
        const p = resolve(distDir, extra);
        if (existsSync(p)) rmSync(p);
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [selectManifestPlugin(mode)],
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
}));

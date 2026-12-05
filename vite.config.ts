import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  root: resolve(import.meta.dirname, "src/popup"),
  base: "",
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    target: "chrome120",
    rollupOptions: {
      input: {
        "index": resolve(import.meta.dirname, "src/popup/index.html"),
        background: resolve(import.meta.dirname, "src/background/main.ts"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "background") return "background.js";
          return "[name].js";
        },
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith(".css")) return "style.css";
          return "[name][extname]";
        },
        chunkFileNames: "chunks/[name]-[hash].js",
      },
    },
  },
  publicDir: resolve(import.meta.dirname, "public"),
});

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import path from "node:path";

export default defineConfig({
  root: "pages-app",
  base: "/ai-karaoke-studio/",
  publicDir: path.resolve(import.meta.dirname, "public"),
  plugins: [react()],
  resolve: {
    alias: {
      "@": import.meta.dirname,
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist-pages"),
    emptyOutDir: true,
    target: "es2022",
  },
});

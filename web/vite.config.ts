import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const target = process.env.WEIGHIN_API ?? "http://localhost:7744";
const proxied = { target, changeOrigin: true };

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": proxied,
      "/mcp": proxied,
      "/openapi.json": proxied,
      "/llms.txt": proxied,
    },
  },
});

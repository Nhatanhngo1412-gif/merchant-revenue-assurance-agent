import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

const enableCloudflareEdge =
  !process.env.VITEST && process.env.VITE_BUILD_TARGET !== "docker";

export default defineConfig({
  plugins: [react(), ...(enableCloudflareEdge ? [cloudflare()] : [])],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules") &&
            (id.includes("/react") ||
              id.includes("\\react") ||
              id.includes("@tanstack") ||
              id.includes("zod"))
          ) {
            return "vendor";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./tests/setup.ts",
    css: true,
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const enableCloudflareEdge =
  !process.env.VITEST &&
  process.env.VITE_BUILD_TARGET !== "docker" &&
  process.env.VITE_BUILD_TARGET !== "vercel" &&
  !process.env.VERCEL;

export default defineConfig(async () => {
  const plugins = [react()];
  if (enableCloudflareEdge) {
    const { cloudflare } = await import("@cloudflare/vite-plugin");
    const cf = cloudflare();
    plugins.push(...(Array.isArray(cf) ? cf : [cf]));
  }
  return {
    plugins,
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
  };
});

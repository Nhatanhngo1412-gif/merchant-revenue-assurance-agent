import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "revguard",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-12-17",
    observability: { enabled: true },
    domains: ["revguard.onlydevs.online", "api-revguard.onlydevs.online"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/health", "/docs", "/openapi.json"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: "3c8f2c6b-847f-4e89-9cfb-2a1f0a26fd6e",
        name: "revguard-prod-db",
      }),
    },
  },
});

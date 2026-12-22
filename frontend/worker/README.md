# `frontend/worker` — Cloudflare Edge D1 & 8-Tool AI Agent Runtime

Production Cloudflare Workers edge modules bound directly to Cloudflare D1 (`revguard-prod-db`, `3c8f2c6b-847f-4e89-9cfb-2a1f0a26fd6e`) for `<1ms` V8 edge execution across `https://revguard.onlydevs.online` and `https://api-revguard.onlydevs.online`.

## Contents
- `promptRegistry.ts` — Canonical Deliverable #8 System Prompts (`v2.2-hack4biz`), 8 Read-Only OpenAI Tool Schemas, 6 Guardrails, RBAC Role Catalog, and Golden Sandbox cases (synchronized 1:1 with `prompt/Prompt_Engineering_Doc.md` and `backend/app/services/prompt_registry.py`).
- `contractMath.ts` — Strict integer-VND fee math, Vietnamese 2026 holiday & `17:00` cut-off business calendar, Decree-13 PII masking, and Web-Standard CSV/XLSX (`DecompressionStream`) batch parser.
- `agentEngine.ts` — Multi-turn OpenAI-compatible Function-Calling loop (`tools`, `tool_choice: "auto"`), scoped 8-tool read-only executor, real-time SSE streaming hooks, and post-LLM guardrails.
- `decisionEngine.ts` — Market-First 6-channel advisory ranking engine (`/advisory`) and household store owner Q&A engine (`/ask-owner`) running directly on Cloudflare D1.
- `openapiSpec.ts` — Deliverable #7 OpenAPI 3.1 JSON specification and interactive Swagger UI renderer (`/docs` and `/api/v1/docs`).

export const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "RevGuard — VPBank AI Merchant Revenue Assurance API",
    version: "2.0.0",
    description:
      "Multi-channel SME revenue reconciliation, 8-tool read-only Function-Calling AI Agent (Deliverable #8), Maker-Checker 2-level approvals, Decree-13 PII masking, and scoped SME lending consent.",
  },
  servers: [
    {
      url: "https://revguard.onlydevs.online",
      description: "Cloudflare Production Unified Platform",
    },
    {
      url: "https://api-revguard.onlydevs.online",
      description: "Cloudflare Standalone API Gateway",
    },
    {
      url: "http://127.0.0.1:8000",
      description: "Local FastAPI Development Server",
    },
  ],
  paths: {
    "/api/v1/health": {
      get: {
        tags: ["Health"],
        summary: "Verify service health, D1/DB adapter, and 8 read-only tool allowlist",
        responses: { "200": { description: "Healthy runtime status" } },
      },
    },
    "/api/v1/roles": {
      get: {
        tags: ["Session & Directory"],
        summary: "List 4 RBAC personas and 5 Golden Sandbox cases",
        responses: { "200": { description: "Role catalog" } },
      },
    },
    "/api/v1/merchants": {
      get: {
        tags: ["Session & Directory"],
        summary: "List 40 official SME merchants (Decree-13 masked, no unconsented revenue)",
        responses: { "200": { description: "Merchant directory" } },
      },
    },
    "/api/v1/benchmarks": {
      get: {
        tags: ["Session & Directory"],
        summary: "Official practice benchmark parity metrics (50/50 T+2, 145/145 COD)",
        responses: { "200": { description: "Benchmark summary" } },
      },
    },
    "/api/v1/merchants/{merchant_id}/workspace": {
      get: {
        tags: ["Reconciliation & Portfolio"],
        summary: "Tenant-scoped reconciliation ledger, KPIs, 6 channels, aging, and VPBank Fit",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "only_exceptions", in: "query", schema: { type: "boolean" } },
          { name: "priority", in: "query", schema: { type: "string" } },
          { name: "root_cause", in: "query", schema: { type: "string" } },
          { name: "channel_group", in: "query", schema: { type: "string" } },
          { name: "q", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Reconciled workspace ledger" },
          "403": { description: "TenantIsolationError (recorded to immutable audit_log)" },
          "404": { description: "Merchant not found" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/orders/{order_id}": {
      get: {
        tags: ["Reconciliation & Portfolio"],
        summary: "5-stage Order-to-Cash evidence detail (PII-masked)",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "order_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Order evidence detail" },
          "403": { description: "Cross-tenant access blocked" },
          "404": { description: "Order not found" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/orders/{order_id}/evidence-pack": {
      get: {
        tags: ["Reconciliation & Portfolio"],
        summary: "Export SHA-256 signed Evidence Pack JSON",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "order_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Signed evidence pack" } },
      },
    },
    "/api/v1/agent/spec": {
      get: {
        tags: ["AI Tool-Calling Agent & Custom API"],
        summary: "Deliverable #8 live System Prompt, model parameters, 8 tool schemas, and 5 guardrails",
        responses: { "200": { description: "Live prompt & tool registry" } },
      },
    },
    "/api/v1/agent/test-connection": {
      post: {
        tags: ["AI Tool-Calling Agent & Custom API"],
        summary: "Live tool_calls capability handshake against any custom OpenAI-compatible API",
        responses: {
          "200": { description: "Live tool-calling probe result" },
          "502": { description: "Upstream LLM error" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/orders/{order_id}/investigate": {
      post: {
        tags: ["AI Tool-Calling Agent & Custom API"],
        summary: "Run multi-turn 8-tool read-only Function-Calling AI Agent investigation",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "order_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Grounded investigation & tool_trace" },
          "403": { description: "Tenant or RBAC violation" },
          "422": { description: "False claim blocked on P4 / NO_ACTION_WAIT" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/approvals": {
      get: {
        tags: ["Maker-Checker Approvals"],
        summary: "List Maker-Checker approval queue for merchant",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Approvals queue" } },
      },
      post: {
        tags: ["Maker-Checker Approvals"],
        summary: "Create Maker-Checker approval proposal for an exception order",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Proposal created" },
          "422": { description: "Blocked on non-exception P4 order" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/approvals/{approval_id}/decide": {
      post: {
        tags: ["Maker-Checker Approvals"],
        summary: "Record L1 Maker or L2 Checker decision (blocks self-approval with HTTP 409)",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "approval_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Decision recorded" },
          "409": { description: "MakerCheckerConflictError (self-approval blocked)" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/approvals/{approval_id}/close": {
      post: {
        tags: ["Maker-Checker Approvals"],
        summary: "Close an APPROVED case with mandatory external proof_ref",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
          { name: "approval_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Case closed" },
          "422": { description: "Missing proof_ref" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/consents": {
      get: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "List scoped merchant consents",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Consent list" } },
      },
      put: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Grant or revoke SME Lending Consent (Merchant Owner exclusive)",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Consent updated" },
          "403": { description: "Non-owner role blocked (BR-09)" },
        },
      },
    },
    "/api/v1/merchants/{merchant_id}/audit-events": {
      get: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "List append-only immutable audit ledger events",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Audit log events" } },
      },
    },
    "/api/v1/portfolio/overview": {
      get: {
        tags: ["Reconciliation & Portfolio"],
        summary: "VPBank RM 40-merchant portfolio, VPBank Fit, AML alerts, and consented SME revenue",
        responses: {
          "200": { description: "Portfolio surveillance overview" },
          "403": { description: "Merchant role blocked" },
        },
      },
    },
    "/api/v1/ingest/sample.csv": {
      get: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Download sample CSV batch file",
        responses: { "200": { description: "CSV file" } },
      },
    },
    "/api/v1/ingest/sample.xlsx": {
      get: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Download 4-scenario sample Excel (.xlsx) workbook for guided walkthrough",
        responses: { "200": { description: "Excel (.xlsx) file" } },
      },
    },
    "/api/v1/merchants/{merchant_id}/ingest": {
      post: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Upload CSV or Excel (.xlsx) batch for instant integer-VND reconciliation",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Reconciled batch result" } },
      },
    },
    "/api/v1/merchants/{merchant_id}/ingest-bundle": {
      post: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Upload multi-file BTC dataset folder (.csv files and/or revenue_assurance.sqlite) for full 40-merchant / 2,400-order compilation",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Compiled BTC dataset workspace" } },
      },
    },
    "/api/v1/merchants/{merchant_id}/uploaded-orders": {
      delete: {
        tags: ["Governance, Audit & Batch Ingest"],
        summary: "Clear single-file trial uploaded orders for merchant without affecting official BTC dataset",
        parameters: [
          { name: "merchant_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Trial orders cleared" } },
      },
    },
  },
};

export function renderSwaggerHtml(openapiUrl = "/api/v1/openapi.json"): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>RevGuard API Docs — VPBank AI Merchant Revenue Assurance</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css" />
  <style>
    body { margin: 0; background: #f5f8f6; font-family: system-ui, sans-serif; }
    .topbar { background: #007a3d !important; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: ${JSON.stringify(openapiUrl)},
      dom_id: "#swagger-ui",
      deepLinking: true,
      persistAuthorization: true
    });
  </script>
</body>
</html>`;
}

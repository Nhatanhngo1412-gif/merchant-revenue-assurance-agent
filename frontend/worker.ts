import {
  getAgentSpecification,
  LLMRuntimeConfig,
  probeCustomLlmConnection,
  RevGuardHttpError,
  runOrderInvestigationEngine,
} from "./worker/agentEngine";
import { runChannelAdvisoryEngine, runOwnerQaEngine } from "./worker/decisionEngine";
import {
  addBusinessDaysVn,
  asIntVnd,
  btcBaseDate,
  buildXlsxBytes,
  daysBetween,
  maskName,
  maskPhone,
  parseCsvRows,
  parseXlsxBytes,
  roundBpsVnd,
  sanitizePii,
  sha256Hex,
} from "./worker/contractMath";
import { OPENAPI_SPEC, renderSwaggerHtml } from "./worker/openapiSpec";
import {
  GOLDEN_SANDBOX_ORDERS,
  MAKER_CHECKER_THRESHOLD_VND,
  PRIORITY_RANK,
  PROMPT_VERSION,
  READONLY_TOOL_NAMES,
  ROLE_BY_KEY,
  ROLE_CATALOG,
  RoleMeta,
  RULE_ENGINE_VERSION,
} from "./worker/promptRegistry";

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1DatabaseBinding {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  REVGUARD_API_ORIGIN?: string;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  DB: D1DatabaseBinding;
  REVGUARD_LLM_BASE_URL?: string;
  REVGUARD_LLM_API_KEY?: string;
  REVGUARD_LLM_MODEL?: string;
}

interface ActorContext {
  role: RoleMeta["role"];
  actorName: string;
  scopedMerchantId: string;
  permissions: RoleMeta["permissions"];
  isGlobalViewer: boolean;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-RevGuard-Role, X-RevGuard-Merchant, X-RevGuard-Actor, X-RevGuard-LLM-Base-Url, X-RevGuard-LLM-Key, X-RevGuard-LLM-Model, X-RevGuard-LLM-Temperature, X-RevGuard-LLM-Max-Rounds, X-RevGuard-LLM-Mode",
};

const SAMPLE_CSV =
  "order_id,channel,provider,external_ref,order_timestamp,order_value_vnd,actual_received_vnd\n" +
  "ORD-UPL-901,cod,GHTK,GHTK-901,2026-11-10 14:20:00,650000,0\n" +
  "ORD-UPL-902,cod,GHTK,GHTK-902,2026-12-01 18:40:00,420000,0\n" +
  "ORD-UPL-903,card,VPBANK_POS,POS-903,2026-11-20 11:15:00,1250000,1205000\n";

const SAMPLE_XLSX_HEADERS = [
  "order_id",
  "channel",
  "provider",
  "external_ref",
  "order_timestamp",
  "order_value_vnd",
  "actual_received_vnd",
] as const;

const SAMPLE_XLSX_ROWS: readonly (readonly (string | number)[])[] = [
  ["ORD-XLSX-901", "cod", "GHTK", "GHTK-901", "2026-11-10 14:20:00", 650000, 0],
  ["ORD-XLSX-902", "cod", "GHTK", "GHTK-902", "2026-12-01 18:40:00", 420000, 0],
  ["ORD-XLSX-903", "card", "ONEPAY", "POS-903", "2026-11-20 11:15:00", 1250000, 1203000],
  ["ORD-XLSX-904", "ewallet", "VNPAY", "VNPAY-904", "2026-11-18 09:30:00", 1450000, 2874480],
  ["ORD-XLSX-905", "vietqr", "VIETQR", "QR-905", "2026-11-25 10:15:00", 320000, 320000],
];

const BTC_CSV_TO_TABLE: Record<string, string> = {
  "merchants.csv": "merchants",
  "sales_orders.csv": "sales_orders",
  "order_lines.csv": "order_lines",
  "payments.csv": "payments",
  "refunds.csv": "refunds",
  "cod_shipments.csv": "cod_shipments",
  "settlements.csv": "settlements",
  "settlement_lines.csv": "settlement_lines",
  "bank_accounts.csv": "bank_accounts",
  "bank_statement.csv": "bank_statement",
  "ar_subledger.csv": "ar_subledger",
  "gl_journal.csv": "gl_journal",
  "cash_drawer_daily.csv": "cash_drawer_daily",
  "ops_tickets.csv": "ops_tickets",
  "merchant_provider_contracts.csv": "merchant_provider_contracts",
  "root_causes.csv": "root_causes",
  "sla_policies.csv": "sla_policies",
  "chart_of_accounts.csv": "chart_of_accounts",
};

const HEADER_ALIASES: Record<string, string> = {
  order_id: "order_id",
  ma_don: "order_id",
  "mã_đơn": "order_id",
  channel: "channel",
  kenh: "channel",
  "kênh": "channel",
  provider: "provider_code",
  provider_code: "provider_code",
  provider_name: "provider_code",
  doi_tac: "provider_code",
  "đối_tác": "provider_code",
  external_ref: "channel_order_ref",
  order_ref_external: "channel_order_ref",
  channel_order_ref: "channel_order_ref",
  ma_tham_chieu: "channel_order_ref",
  order_timestamp: "order_time",
  order_time: "order_time",
  ngay_don: "order_time",
  "ngày_đơn": "order_time",
  date: "order_time",
  order_value_vnd: "customer_payable_vnd",
  customer_payable_vnd: "customer_payable_vnd",
  so_tien: "customer_payable_vnd",
  "số_tiền": "customer_payable_vnd",
  amount: "customer_payable_vnd",
  actual_received_vnd: "actual_received_vnd",
  thuc_nhan: "actual_received_vnd",
  "thực_nhận": "actual_received_vnd",
};

const CHANNEL_MAP: Record<string, [string, string, string, number, number, number]> = {
  cod: ["WEB", "COD", "cod", 150, 11000, 5],
  vietqr: ["POS", "VIETQR", "vietqr_transfer", 0, 0, 1],
  qr: ["POS", "VIETQR", "vietqr_transfer", 0, 0, 1],
  card: ["POS", "CARD", "card", 160, 0, 2],
  pos: ["POS", "CARD", "card", 160, 0, 2],
  ewallet: ["WEB", "EWALLET", "ewallet", 150, 0, 2],
  marketplace: ["SHOPEE", "ESCROW", "marketplace", 450, 0, 3],
  shopee: ["SHOPEE", "ESCROW", "marketplace", 450, 0, 3],
  cash: ["POS", "CASH", "cash", 0, 0, 0],
};

const CHANNEL_GROUP_VI: Record<string, string> = {
  cash: "Tiền mặt tại quầy",
  vietqr_transfer: "VietQR & Chuyển khoản",
  card: "Thẻ (POS & Web)",
  ewallet: "Ví điện tử & QR cổng",
  cod: "COD (Giao vận)",
  marketplace: "Sàn TMĐT & Giao đồ ăn",
};

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function shortHex(len: number): string {
  return crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, len);
}

async function d1First<T = Record<string, any>>(
  db: D1DatabaseBinding,
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const cleanParams = params.map((p) => (p === undefined ? null : p));
  return db.prepare(sql).bind(...cleanParams).first<T>();
}

async function d1All<T = Record<string, any>>(
  db: D1DatabaseBinding,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const cleanParams = params.map((p) => (p === undefined ? null : p));
  const res = await db.prepare(sql).bind(...cleanParams).all<T>();
  return res.results ?? [];
}

async function d1Run(db: D1DatabaseBinding, sql: string, params: unknown[] = []): Promise<void> {
  const cleanParams = params.map((p) => (p === undefined ? null : p));
  await db.prepare(sql).bind(...cleanParams).run();
}

function resolveActorContext(request: Request): ActorContext {
  const rawRole = (request.headers.get("X-RevGuard-Role") || "merchant_accountant")
    .trim()
    .toLowerCase();
  const meta = ROLE_BY_KEY[rawRole];
  if (!meta) {
    throw new RevGuardHttpError(
      403,
      "RBAC_PERMISSION_DENIED",
      `Vai trò RBAC không hợp lệ: '${rawRole}'.`,
    );
  }
  const rawActor = request.headers.get("X-RevGuard-Actor");
  let decodedActor = "";
  if (rawActor) {
    try {
      decodedActor = decodeURIComponent(rawActor).trim();
    } catch {
      decodedActor = rawActor.trim();
    }
  }
  const rawMerchant = request.headers.get("X-RevGuard-Merchant");
  return {
    role: meta.role,
    actorName: decodedActor || meta.actor_name,
    scopedMerchantId: rawMerchant?.trim() ? rawMerchant.trim().toUpperCase() : meta.default_merchant_id,
    permissions: meta.permissions,
    isGlobalViewer: meta.role === "bank_rm" || meta.role === "ops_auditor",
  };
}

function resolveLlmConfig(request: Request, env: Env): LLMRuntimeConfig {
  const mode = (request.headers.get("X-RevGuard-LLM-Mode") || "").trim().toLowerCase();
  const defaultBase = env.REVGUARD_LLM_BASE_URL || "https://api.openai.com/v1";
  const defaultModel = env.REVGUARD_LLM_MODEL || "gpt-4o-mini";

  if (mode === "offline") {
    return {
      baseUrl: defaultBase,
      apiKey: "",
      model: "deterministic-engine-v2",
      temperature: 0.0,
      topP: 1.0,
      maxTokens: 1200,
      maxToolRounds: 5,
      source: "offline_forced",
    };
  }

  const hdrKey = (request.headers.get("X-RevGuard-LLM-Key") || "").trim();
  const hdrBase = (request.headers.get("X-RevGuard-LLM-Base-Url") || "").trim();
  const hdrModel = (request.headers.get("X-RevGuard-LLM-Model") || "").trim();
  const hdrTemp = request.headers.get("X-RevGuard-LLM-Temperature");
  const hdrRounds = request.headers.get("X-RevGuard-LLM-Max-Rounds");

  const tempVal = hdrTemp !== null && hdrTemp !== "" ? Number(hdrTemp) : 0.0;
  const roundsVal = hdrRounds !== null && hdrRounds !== "" ? Number.parseInt(hdrRounds, 10) : 5;

  return {
    baseUrl: hdrBase || defaultBase,
    apiKey: hdrKey || (env.REVGUARD_LLM_API_KEY || "").trim(),
    model: hdrModel || defaultModel,
    temperature: Number.isNaN(tempVal) ? 0.0 : Math.max(0, Math.min(1, tempVal)),
    topP: 1.0,
    maxTokens: 1200,
    maxToolRounds: Number.isNaN(roundsVal) ? 5 : Math.max(1, Math.min(8, roundsVal)),
    source: hdrKey ? "custom_ui" : "server_env",
  };
}

async function appendAuditEvent(
  db: D1DatabaseBinding,
  params: {
    merchantId: string;
    actor: string;
    action: string;
    orderId?: string | null;
    ruleVersion?: string;
    sourceRecordIds?: string[];
    payload?: Record<string, unknown>;
  },
) {
  const now = new Date().toISOString();
  const event = {
    event_id: `EVT-${shortHex(12)}`,
    merchant_id: params.merchantId,
    order_id: params.orderId ?? null,
    actor: (params.actor || "system").trim() || "system",
    action: params.action,
    rule_version: params.ruleVersion ?? RULE_ENGINE_VERSION,
    source_record_ids: params.sourceRecordIds ?? [],
    payload: sanitizePii(params.payload ?? {}),
    created_at: now,
  };
  await d1Run(
    db,
    "INSERT INTO audit_log (event_id, merchant_id, order_id, actor, action, rule_version, source_record_ids_json, payload_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    [
      event.event_id,
      event.merchant_id,
      event.order_id,
      event.actor,
      event.action,
      event.rule_version,
      JSON.stringify(event.source_record_ids),
      JSON.stringify(event.payload),
      event.created_at,
    ],
  );
  return event;
}

async function enforceTenantScope(
  db: D1DatabaseBinding,
  actor: ActorContext,
  targetMerchantId: string,
): Promise<void> {
  if (actor.isGlobalViewer) return;
  if (actor.scopedMerchantId !== targetMerchantId) {
    await appendAuditEvent(db, {
      merchantId: targetMerchantId,
      actor: actor.actorName,
      action: "cross_tenant_access_blocked",
      ruleVersion: "rbac-v2.0",
      sourceRecordIds: [targetMerchantId],
      payload: {
        actor_role: actor.role,
        scoped_merchant_id: actor.scopedMerchantId,
        attempted_merchant_id: targetMerchantId,
      },
    });
    throw new RevGuardHttpError(
      403,
      "TENANT_ISOLATION_VIOLATION",
      `Chặn truy cập chéo (BR-08): vai trò '${actor.role}' đang khóa phạm vi tại '${actor.scopedMerchantId}', không được phép đọc hoặc thao tác dữ liệu của '${targetMerchantId}'.`,
      {
        scoped_merchant_id: actor.scopedMerchantId,
        target_merchant_id: targetMerchantId,
      },
    );
  }
}

function deserializeApproval(row: Record<string, any>) {
  return {
    approval_id: String(row.approval_id),
    proposal_id: String(row.proposal_id),
    merchant_id: String(row.merchant_id),
    order_id: String(row.order_id),
    required_approvers: Number(row.required_approvers),
    approver_1: row.approver_1 ?? null,
    approver_1_at: row.approver_1_at ?? null,
    approver_2: row.approver_2 ?? null,
    approver_2_at: row.approver_2_at ?? null,
    status: String(row.status),
    closure_proof_ref: row.closure_proof_ref ?? null,
    reject_reason: row.reject_reason ?? null,
    proposal: JSON.parse(String(row.proposal_json || "{}")),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

async function listApprovalsForMerchant(db: D1DatabaseBinding, merchantId: string) {
  const rows = await d1All(
    db,
    "SELECT * FROM approvals WHERE merchant_id = ? ORDER BY created_at DESC",
    [merchantId],
  );
  return rows.map(deserializeApproval);
}

async function listConsentsForMerchant(db: D1DatabaseBinding, merchantId: string) {
  const rows = await d1All(
    db,
    "SELECT * FROM consents WHERE merchant_id = ? ORDER BY scope ASC",
    [merchantId],
  );
  return rows.map((r) => ({
    merchant_id: String(r.merchant_id),
    scope: String(r.scope),
    granted: Boolean(r.granted) && r.revoked_at === null,
    granted_by: String(r.granted_by),
    updated_at: String(r.updated_at),
    revoked_at: r.revoked_at ? String(r.revoked_at) : null,
  }));
}

async function listAuditEvents(
  db: D1DatabaseBinding,
  merchantId: string,
  orderId: string | null,
  limit: number,
) {
  const rows = orderId
    ? await d1All(
        db,
        "SELECT * FROM audit_log WHERE merchant_id = ? AND order_id = ? ORDER BY created_at DESC LIMIT ?",
        [merchantId, orderId, limit],
      )
    : await d1All(
        db,
        "SELECT * FROM audit_log WHERE merchant_id = ? ORDER BY created_at DESC LIMIT ?",
        [merchantId, limit],
      );
  return rows.map((r) => ({
    event_id: String(r.event_id),
    merchant_id: String(r.merchant_id),
    order_id: r.order_id ? String(r.order_id) : null,
    actor: String(r.actor),
    action: String(r.action),
    rule_version: r.rule_version ? String(r.rule_version) : null,
    source_record_ids: JSON.parse(String(r.source_record_ids_json || "[]")),
    payload: JSON.parse(String(r.payload_json || "{}")),
    created_at: String(r.created_at),
  }));
}

async function createApprovalProposal(
  db: D1DatabaseBinding,
  actor: ActorContext,
  merchantId: string,
  orderId: string,
  rationaleOverride?: string | null,
) {
  await enforceTenantScope(db, actor, merchantId);
  if (!actor.permissions.can_propose) {
    throw new RevGuardHttpError(
      403,
      "RBAC_PERMISSION_DENIED",
      "Vai trò hiện tại không được phép khởi tạo đề xuất xử lý tài chính cho cửa hàng.",
    );
  }

  const row = await d1First(
    db,
    "SELECT summary_json FROM reconciled_orders WHERE merchant_id = ? AND order_id = ?",
    [merchantId, orderId],
  );
  if (!row) {
    throw new RevGuardHttpError(
      404,
      "RESOURCE_NOT_FOUND",
      `Không tìm thấy đơn '${orderId}' thuộc cửa hàng '${merchantId}'.`,
    );
  }

  const rec = JSON.parse(String(row.summary_json));
  if (!rec.is_exception || rec.root_cause_code === "IN_TRANSIT" || rec.root_cause_code === "NONE") {
    throw new RevGuardHttpError(
      422,
      "DOMAIN_VALIDATION_ERROR",
      `Đơn '${orderId}' thuộc nhóm '${rec.root_cause_code}' (NO ACTION / WAIT — 0 ₫ rủi ro mở), hệ thống chặn tạo khiếu nại giả theo BR-05.`,
    );
  }

  const existingRow = await d1First(
    db,
    "SELECT * FROM approvals WHERE merchant_id = ? AND order_id = ? AND status IN ('PENDING', 'AWAITING_SECOND_APPROVER', 'APPROVED') ORDER BY created_at DESC LIMIT 1",
    [merchantId, orderId],
  );
  if (existingRow) {
    return deserializeApproval(existingRow);
  }

  const amountAtStake = Math.abs(Number(rec.open_exposure_vnd));
  const mustTwo = Boolean(
    rec.requires_two_approvers ||
      amountAtStake > MAKER_CHECKER_THRESHOLD_VND ||
      rec.priority === "P0" ||
      rec.is_book_change,
  );
  const reqApprovers = mustTwo ? 2 : 1;
  const now = new Date().toISOString();

  const proposal = {
    proposal_id: `PROP-${merchantId}-${orderId}`,
    merchant_id: merchantId,
    order_id: orderId,
    root_cause_code: rec.root_cause_code,
    root_cause_name_vi: rec.root_cause_name_vi,
    priority: rec.priority,
    amount_at_stake_vnd: amountAtStake,
    recommended_action: (rationaleOverride || "").trim() || rec.default_action_vi,
    required_approvers: reqApprovers,
    source_record_ids: rec.evidence_ids ?? [orderId],
    rule_version: RULE_ENGINE_VERSION,
  };

  const record = {
    approval_id: `APR-${orderId}-${shortHex(6)}`,
    proposal_id: proposal.proposal_id,
    merchant_id: merchantId,
    order_id: orderId,
    required_approvers: reqApprovers,
    approver_1: null as string | null,
    approver_1_at: null as string | null,
    approver_2: null as string | null,
    approver_2_at: null as string | null,
    status: "PENDING",
    closure_proof_ref: null as string | null,
    reject_reason: null as string | null,
    proposal,
    created_at: now,
    updated_at: now,
  };

  await d1Run(
    db,
    "INSERT INTO approvals (approval_id, proposal_id, merchant_id, order_id, required_approvers, approver_1, approver_1_at, approver_2, approver_2_at, status, closure_proof_ref, reject_reason, proposal_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      record.approval_id,
      record.proposal_id,
      record.merchant_id,
      record.order_id,
      record.required_approvers,
      null,
      null,
      null,
      null,
      record.status,
      null,
      null,
      JSON.stringify(proposal),
      now,
      now,
    ],
  );

  await appendAuditEvent(db, {
    merchantId,
    orderId,
    actor: actor.actorName,
    action: "approval_created",
    sourceRecordIds: proposal.source_record_ids,
    payload: {
      approval_id: record.approval_id,
      required_approvers: reqApprovers,
      amount_at_stake_vnd: amountAtStake,
      priority: rec.priority,
    },
  });
  return record;
}

async function getScopedOrderDetail(
  db: D1DatabaseBinding,
  actor: ActorContext,
  merchantId: string,
  orderId: string,
) {
  await enforceTenantScope(db, actor, merchantId);
  const globalRow = await d1First(
    db,
    "SELECT order_id, merchant_id, summary_json, detail_json FROM reconciled_orders WHERE order_id = ?",
    [orderId],
  );
  if (!globalRow) {
    throw new RevGuardHttpError(404, "RESOURCE_NOT_FOUND", `Không tìm thấy đơn hàng '${orderId}'.`);
  }
  if (String(globalRow.merchant_id) !== merchantId) {
    await appendAuditEvent(db, {
      merchantId: String(globalRow.merchant_id),
      actor: actor.actorName,
      action: "cross_tenant_access_blocked",
      ruleVersion: "rbac-v2.0",
      sourceRecordIds: [orderId],
      payload: {
        actor_role: actor.role,
        scoped_merchant_id: actor.scopedMerchantId,
        attempted_merchant_id: String(globalRow.merchant_id),
      },
    });
    throw new RevGuardHttpError(
      403,
      "TENANT_ISOLATION_VIOLATION",
      `Chặn truy cập chéo (BR-08): đơn '${orderId}' không thuộc cửa hàng '${merchantId}'.`,
    );
  }
  const detail = JSON.parse(String(globalRow.detail_json));
  const approvals = (await listApprovalsForMerchant(db, merchantId)).filter(
    (a) => a.order_id === orderId,
  );
  detail.existing_approvals = approvals;
  return detail;
}

async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // OpenAPI JSON & Interactive Swagger UI
  if (method === "GET" && (path === "/openapi.json" || path === "/api/v1/openapi.json")) {
    return jsonResponse(OPENAPI_SPEC);
  }
  if (method === "GET" && (path === "/docs" || path === "/api/v1/docs")) {
    return new Response(renderSwaggerHtml("/api/v1/openapi.json"), {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", ...CORS_HEADERS },
    });
  }

  // Health Check (Live Cloudflare D1 connectivity & row-count verification)
  if (method === "GET" && (path === "/health" || path === "/api/v1/health")) {
    const counts = await d1First(
      env.DB,
      "SELECT (SELECT COUNT(*) FROM merchants) AS merchants, (SELECT COUNT(*) FROM reconciled_orders) AS reconciled_orders, (SELECT COUNT(*) FROM sales_orders) AS sales_orders, (SELECT COUNT(*) FROM payments) AS payments, (SELECT COUNT(*) FROM bank_statement) AS bank_statement, (SELECT COUNT(*) FROM gl_journal) AS gl_journal",
    ).catch(() => null);
    return jsonResponse({
      status: "ok",
      service: "revguard-api",
      version: "2.2.0",
      database_backend: "cloudflare_d1",
      d1_database: "revguard-prod-db",
      d1_counts: counts,
      readonly_tools_count: READONLY_TOOL_NAMES.size,
      write_tools_count: 0,
      readonly_tools: Array.from(READONLY_TOOL_NAMES).sort(),
      prompt_version: PROMPT_VERSION,
      rule_engine_version: RULE_ENGINE_VERSION,
    });
  }

  // Roles, Merchants & Benchmarks
  if (method === "GET" && path === "/api/v1/roles") {
    return jsonResponse({ roles: ROLE_CATALOG, golden_orders: GOLDEN_SANDBOX_ORDERS });
  }

  if (method === "GET" && path === "/api/v1/merchants") {
    const rows = await d1All(
      env.DB,
      "SELECT merchant_id, merchant_name, legal_name, industry_name, business_type, business_type_vi, city, district, bank_name, account_masked, vat_registered, size_band, channels_json FROM merchants ORDER BY CASE merchant_id WHEN 'MCH-018' THEN 0 WHEN 'MCH-011' THEN 1 ELSE 2 END, merchant_id ASC",
    );
    const merchants = rows.map((r) => ({
      merchant_id: r.merchant_id,
      merchant_name: r.merchant_name,
      legal_name: r.legal_name,
      industry_name: r.industry_name,
      business_type: r.business_type,
      business_type_vi: r.business_type_vi,
      city: r.city,
      district: r.district,
      bank_name: r.bank_name,
      account_masked: r.account_masked,
      vat_registered: Boolean(r.vat_registered),
      size_band: r.size_band,
      channels: JSON.parse(String(r.channels_json || "[]")),
    }));
    return jsonResponse({ count: merchants.length, merchants });
  }

  if (method === "GET" && path === "/api/v1/benchmarks") {
    const row = await d1First(
      env.DB,
      "SELECT payload_json FROM benchmarks_meta WHERE meta_key = ?",
      ["official_benchmark"],
    );
    return jsonResponse(row ? JSON.parse(String(row.payload_json)) : {});
  }

  // Deliverable #8 Agent Spec & Custom LLM API Handshake
  if (method === "GET" && path === "/api/v1/agent/spec") {
    const cfg = resolveLlmConfig(request, env);
    return jsonResponse(getAgentSpecification(cfg));
  }

  if (method === "POST" && path === "/api/v1/agent/test-connection") {
    const hdrCfg = resolveLlmConfig(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const effective: LLMRuntimeConfig = {
      baseUrl: String(body.base_url || "").trim() || hdrCfg.baseUrl,
      apiKey: String(body.api_key || "").trim() || hdrCfg.apiKey,
      model: String(body.model || "").trim() || hdrCfg.model,
      temperature:
        body.temperature !== undefined && body.temperature !== null
          ? Number(body.temperature)
          : hdrCfg.temperature,
      topP: 1.0,
      maxTokens: 1200,
      maxToolRounds:
        body.max_tool_rounds !== undefined && body.max_tool_rounds !== null
          ? Number(body.max_tool_rounds)
          : hdrCfg.maxToolRounds,
      source: "test_probe",
    };
    return jsonResponse(await probeCustomLlmConnection(effective));
  }

  // Sample CSV & XLSX Download
  if (method === "GET" && path === "/api/v1/ingest/sample.csv") {
    return new Response(SAMPLE_CSV, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="revguard_sample_orders.csv"',
        ...CORS_HEADERS,
      },
    });
  }

  if (method === "GET" && path === "/api/v1/ingest/sample.xlsx") {
    const xlsxBytes = buildXlsxBytes(SAMPLE_XLSX_HEADERS, SAMPLE_XLSX_ROWS);
    return new Response(xlsxBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="revguard_sample_orders_4_scenarios.xlsx"',
        ...CORS_HEADERS,
      },
    });
  }

  // VPBank RM Portfolio Overview
  if (method === "GET" && path === "/api/v1/portfolio/overview") {
    const actor = resolveActorContext(request);
    if (!actor.permissions.can_view_portfolio) {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Chỉ Chuyên viên QHKH VPBank (bank_rm) và Kiểm toán nội bộ (ops_auditor) mới được xem danh mục 40 cửa hàng.",
      );
    }
    const [summaryRows, consentRows, benchRow] = await Promise.all([
      d1All(env.DB, "SELECT summary_json FROM merchants ORDER BY merchant_id ASC"),
      d1All(
        env.DB,
        "SELECT merchant_id FROM consents WHERE scope = 'SME_LENDING_VERIFIED_REVENUE' AND granted = 1 AND revoked_at IS NULL",
      ),
      d1First(env.DB, "SELECT payload_json FROM benchmarks_meta WHERE meta_key = 'official_benchmark'"),
    ]);

    const consentedMids = new Set(consentRows.map((r) => String(r.merchant_id)));
    const benchmarks = benchRow ? JSON.parse(String(benchRow.payload_json)) : {};
    const merchantsView: Record<string, any>[] = [];
    const allAmlLines: Record<string, any>[] = [];
    let totalGmv = 0;
    let totalLeakage = 0;
    let totalOrders = 0;
    let totalExceptions = 0;

    for (const row of summaryRows) {
      const s = JSON.parse(String(row.summary_json));
      const mid = String(s.merchant_id);
      const isConsented = consentedMids.has(mid);
      totalGmv += Number(s.gmv_vnd);
      totalLeakage += Number(s.open_exposure_abs_vnd);
      totalOrders += Number(s.total_orders);
      totalExceptions += Number(s.exception_orders);

      for (const ns of s.non_sales_lines ?? []) {
        if (ns.category === "OWNER_TOPUP" || ns.category === "UNIDENTIFIED_TRANSFER") {
          allAmlLines.push(ns);
        }
      }

      merchantsView.push({
        merchant_id: mid,
        merchant_name: s.merchant_name,
        industry_name: s.industry_name,
        business_type_vi: s.business_type_vi,
        city: s.city,
        bank_name: s.bank_name,
        account_masked: s.account_masked,
        total_orders: s.total_orders,
        exception_orders: s.exception_orders,
        match_rate_pct: s.match_rate_pct,
        gmv_vnd: s.gmv_vnd,
        open_exposure_abs_vnd: s.open_exposure_abs_vnd,
        p0_count: s.p0_count,
        p1_count: s.p1_count,
        aml_alert_count: s.aml_alert_count,
        sme_lending_locked: !isConsented,
        verified_revenue_vnd: isConsented ? s.verified_revenue_vnd : null,
        top_vpbank_product:
          Array.isArray(s.vpbank_fit) && s.vpbank_fit.length > 0
            ? s.vpbank_fit[0].product
            : "VPBank NEOBiz",
        vpbank_fit: s.vpbank_fit ?? [],
      });
    }

    merchantsView.sort(
      (a, b) =>
        Number(b.open_exposure_abs_vnd) - Number(a.open_exposure_abs_vnd) ||
        String(a.merchant_id).localeCompare(String(b.merchant_id)),
    );

    return jsonResponse({
      as_of_date: "2026-12-02",
      totals: {
        merchant_count: merchantsView.length,
        total_orders: totalOrders,
        total_exceptions: totalExceptions,
        total_gmv_vnd: totalGmv,
        total_leakage_vnd: totalLeakage,
        consented_lending_count: consentedMids.size,
        aml_alert_count: allAmlLines.length,
      },
      benchmarks,
      merchants: merchantsView,
      aml_alerts: allAmlLines,
    });
  }

  // Merchant Workspace: GET /api/v1/merchants/:merchant_id/workspace
  const wsMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/workspace$/);
  if (method === "GET" && wsMatch) {
    const merchantId = decodeURIComponent(wsMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);

    const mRow = await d1First(
      env.DB,
      "SELECT summary_json FROM merchants WHERE merchant_id = ?",
      [merchantId],
    );
    if (!mRow) {
      throw new RevGuardHttpError(404, "RESOURCE_NOT_FOUND", `Không tìm thấy cửa hàng '${merchantId}'.`);
    }
    const summary = JSON.parse(String(mRow.summary_json));

    const [orderRows, consents, approvals] = await Promise.all([
      d1All(
        env.DB,
        "SELECT summary_json FROM reconciled_orders WHERE merchant_id = ? ORDER BY is_exception DESC, priority_rank ASC, ABS(open_exposure_vnd) DESC, overdue_days DESC, order_id ASC",
        [merchantId],
      ),
      listConsentsForMerchant(env.DB, merchantId),
      listApprovalsForMerchant(env.DB, merchantId),
    ]);

    const allOrders = orderRows.map((r) => JSON.parse(String(r.summary_json)));
    const aging: Record<string, { count: number; exposure_vnd: number }> = {
      "0-7d": { count: 0, exposure_vnd: 0 },
      "8-30d": { count: 0, exposure_vnd: 0 },
      "31-60d": { count: 0, exposure_vnd: 0 },
      "60d+": { count: 0, exposure_vnd: 0 },
    };
    const rcMap = new Map<
      string,
      { code: string; name_vi: string; priority: string; count: number; exposure_vnd: number }
    >();

    for (const o of allOrders) {
      if (o.is_exception) {
        const bucket = String(o.aging_bucket || "0-7d");
        if (aging[bucket]) {
          aging[bucket].count += 1;
          aging[bucket].exposure_vnd += Math.abs(Number(o.open_exposure_vnd));
        }
        const rc = String(o.root_cause_code);
        const cur = rcMap.get(rc) ?? {
          code: rc,
          name_vi: o.root_cause_name_vi,
          priority: o.priority,
          count: 0,
          exposure_vnd: 0,
        };
        cur.count += 1;
        cur.exposure_vnd += Math.abs(Number(o.open_exposure_vnd));
        rcMap.set(rc, cur);
      }
    }

    let filtered = [...allOrders];
    const onlyExc = url.searchParams.get("only_exceptions") === "true";
    const prio = url.searchParams.get("priority");
    const rcFilter = url.searchParams.get("root_cause");
    const cgFilter = url.searchParams.get("channel_group");
    const qFilter = url.searchParams.get("q");

    if (onlyExc) filtered = filtered.filter((o) => Boolean(o.is_exception));
    if (prio && prio.trim()) {
      const pUp = prio.trim().toUpperCase();
      filtered = filtered.filter((o) => o.priority === pUp);
    }
    if (rcFilter && rcFilter.trim()) {
      const rcUp = rcFilter.trim().toUpperCase();
      filtered = filtered.filter((o) => o.root_cause_code === rcUp);
    }
    if (cgFilter && cgFilter.trim()) {
      const cg = cgFilter.trim().toLowerCase();
      filtered = filtered.filter((o) => o.channel_group === cg);
    }
    if (qFilter && qFilter.trim()) {
      const ql = qFilter.trim().toLowerCase();
      filtered = filtered.filter(
        (o) =>
          String(o.order_id).toLowerCase().includes(ql) ||
          String(o.channel_order_ref).toLowerCase().includes(ql) ||
          String(o.provider_code).toLowerCase().includes(ql) ||
          String(o.root_cause_code).toLowerCase().includes(ql) ||
          String(o.root_cause_name_vi).toLowerCase().includes(ql),
      );
    }

    const lendingGranted = consents.some(
      (c) => c.scope === "SME_LENDING_VERIFIED_REVENUE" && c.granted,
    );
    const vpbankFitGranted = consents.some(
      (c) => c.scope === "VPBANK_PRODUCT_FIT" && c.granted,
    );
    const pendingCnt = approvals.filter(
      (a) => a.status === "PENDING" || a.status === "AWAITING_SECOND_APPROVER",
    ).length;

    const totalOrders = allOrders.length;
    const excOrders = allOrders.filter((o) => Boolean(o.is_exception));
    const matchedOrders = totalOrders - excOrders.length;
    const exposureAbs = excOrders.reduce((acc, o) => acc + Math.abs(Number(o.open_exposure_vnd)), 0);
    const expectedNet = allOrders.reduce((acc, o) => acc + Number(o.contractual_net_vnd), 0);
    const actualRec = allOrders.reduce((acc, o) => acc + Number(o.actual_received_vnd), 0);
    const gmvTotal = allOrders.reduce((acc, o) => acc + Number(o.gmv_vnd), 0);
    const totalDeductions = allOrders.reduce((acc, o) => acc + Number(o.deductions_vnd ?? 0), 0);
    const effectiveFeePct =
      gmvTotal > 0
        ? ((totalDeductions * 100) / gmvTotal).toFixed(2)
        : String(summary.effective_fee_pct ?? "0.00");
    const settledList = allOrders
      .map((o) => o.settled_days)
      .filter((d) => d !== null && d !== undefined)
      .map(Number);
    const avgSettlementDays =
      settledList.length > 0
        ? Math.round((settledList.reduce((a, b) => a + b, 0) / settledList.length) * 10) / 10
        : (summary.avg_settlement_days ?? null);
    const chargebackUrgent = allOrders.filter((o) => o.root_cause_code === "CHARGEBACK").length;
    const matchPct = totalOrders > 0 ? ((matchedOrders * 100) / totalOrders).toFixed(2) : "100.00";

    const rcBreakdown = Array.from(rcMap.values()).sort(
      (a, b) =>
        (PRIORITY_RANK[a.priority] ?? 4) - (PRIORITY_RANK[b.priority] ?? 4) ||
        b.exposure_vnd - a.exposure_vnd,
    );

    return jsonResponse({
      as_of_date: "2026-12-02",
      golden_orders: GOLDEN_SANDBOX_ORDERS,
      merchant: {
        merchant_id: summary.merchant_id,
        merchant_name: summary.merchant_name,
        legal_name: summary.legal_name,
        industry_name: summary.industry_name,
        business_type_vi: summary.business_type_vi,
        city: summary.city,
        district: summary.district,
        bank_name: summary.bank_name,
        account_masked: summary.account_masked,
        vat_registered: summary.vat_registered,
        channels_raw: summary.channels_raw,
      },
      kpis: {
        total_orders: totalOrders,
        matched_orders: matchedOrders,
        exception_orders: excOrders.length,
        match_rate_pct: matchPct,
        gmv_vnd: gmvTotal,
        expected_net_vnd: expectedNet,
        actual_received_vnd: actualRec,
        open_exposure_abs_vnd: exposureAbs,
        open_exposure_signed_vnd: excOrders.reduce(
          (acc, o) => acc + Number(o.open_exposure_vnd),
          0,
        ),
        total_deductions_vnd: totalDeductions,
        effective_fee_pct: effectiveFeePct,
        avg_settlement_days: avgSettlementDays,
        chargeback_urgent_count: chargebackUrgent,
        p0_count: excOrders.filter((o) => o.priority === "P0").length,
        p1_count: excOrders.filter((o) => o.priority === "P1").length,
        pending_approvals: pendingCnt,
        aml_alert_count: summary.aml_alert_count,
        period_adjustments_vnd: summary.period_adjustments_vnd,
      },
      sme_lending: {
        locked: !lendingGranted,
        verified_revenue_vnd: lendingGranted ? Math.max(0, expectedNet - exposureAbs) : null,
      },
      vpbank_fit_consented: vpbankFitGranted,
      channels_6: summary.channels_6,
      aging,
      root_cause_breakdown: rcBreakdown,
      fraud_flags: summary.fraud_flags,
      vpbank_fit: summary.vpbank_fit,
      non_sales_lines: summary.non_sales_lines,
      period_adjustments: summary.period_adjustments ?? [],
      consents,
      approvals_count: approvals.length,
      orders: filtered,
    });
  }

  // Order Detail: GET /api/v1/merchants/:merchant_id/orders/:order_id
  const orderDetailMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/orders\/([^/]+)$/);
  if (method === "GET" && orderDetailMatch) {
    const merchantId = decodeURIComponent(orderDetailMatch[1]).toUpperCase();
    const orderId = decodeURIComponent(orderDetailMatch[2]).toUpperCase();
    const actor = resolveActorContext(request);
    const detail = await getScopedOrderDetail(env.DB, actor, merchantId, orderId);
    return jsonResponse(detail);
  }

  // Signed Evidence Pack: GET /api/v1/merchants/:merchant_id/orders/:order_id/evidence-pack
  const evMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/orders\/([^/]+)\/evidence-pack$/);
  if (method === "GET" && evMatch) {
    const merchantId = decodeURIComponent(evMatch[1]).toUpperCase();
    const orderId = decodeURIComponent(evMatch[2]).toUpperCase();
    const actor = resolveActorContext(request);
    const detail = await getScopedOrderDetail(env.DB, actor, merchantId, orderId);
    const rec = detail.summary;
    const auditTrail = await listAuditEvents(env.DB, merchantId, orderId, 30);

    const canonicalBody: Record<string, unknown> = {
      pack_version: "revguard-evidence-v2.0",
      generated_at: new Date().toISOString(),
      generated_by: actor.actorName,
      rule_engine_version: RULE_ENGINE_VERSION,
      prompt_version: PROMPT_VERSION,
      pii_compliance: "Decree 13/2023/ND-CP Masked",
      merchant_id: merchantId,
      order_id: orderId,
      verdict_summary: rec,
      money_timeline: detail.money_timeline,
      contract: detail.contract,
      payments: detail.payments,
      settlements: detail.settlements,
      bank_lines: detail.bank_lines,
      cod_shipment: detail.cod_shipment,
      ar_subledger: detail.ar_subledger,
      existing_approvals: detail.existing_approvals,
      audit_trail: auditTrail,
    };

    const digest = await sha256Hex(JSON.stringify(canonicalBody));
    canonicalBody.integrity_sha256 = digest;

    await appendAuditEvent(env.DB, {
      merchantId,
      orderId,
      actor: actor.actorName,
      action: "evidence_pack_exported",
      sourceRecordIds: rec.evidence_ids ?? [orderId],
      payload: { integrity_sha256: digest },
    });
    return jsonResponse(canonicalBody);
  }

  // AI Agent Investigation: POST /api/v1/merchants/:merchant_id/orders/:order_id/investigate
  const invMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/orders\/([^/]+)\/investigate$/);
  if (method === "POST" && invMatch) {
    const merchantId = decodeURIComponent(invMatch[1]).toUpperCase();
    const orderId = decodeURIComponent(invMatch[2]).toUpperCase();
    const actor = resolveActorContext(request);
    const llmConfig = resolveLlmConfig(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;

    const detail = await getScopedOrderDetail(env.DB, actor, merchantId, orderId);
    const investigation = await runOrderInvestigationEngine({
      actorName: actor.actorName,
      merchantId,
      orderId,
      detail,
      llmConfig,
      question: String(body.question || ""),
      customSystemPrompt: body.custom_system_prompt ? String(body.custom_system_prompt) : null,
    });

    await appendAuditEvent(env.DB, {
      merchantId,
      orderId,
      actor: actor.actorName,
      action: "ai_agent_order_investigated",
      sourceRecordIds: investigation.cited_evidence_ids,
      payload: {
        ai_mode: investigation.ai_mode,
        model: investigation.llm_metadata.model,
        tool_rounds: investigation.llm_metadata.tool_rounds,
        tools_called: investigation.tool_trace.map((t) => t.tool_name),
        root_cause_code: investigation.root_cause_code,
        priority: investigation.priority,
        open_exposure_vnd: investigation.open_exposure_vnd,
        pii_masked: true,
      },
    });

    let approval = null;
    if (body.create_proposal && !investigation.abstained) {
      approval = await createApprovalProposal(
        env.DB,
        actor,
        merchantId,
        orderId,
        investigation.recommended_action_vi,
      );
    }

    return jsonResponse({ investigation, approval });
  }

  // AI Agent Streaming Investigation (SSE): POST /api/v1/merchants/:merchant_id/orders/:order_id/investigate-stream
  const invStreamMatch = path.match(
    /^\/api\/v1\/merchants\/([^/]+)\/orders\/([^/]+)\/investigate-stream$/,
  );
  if (method === "POST" && invStreamMatch) {
    const merchantId = decodeURIComponent(invStreamMatch[1]).toUpperCase();
    const orderId = decodeURIComponent(invStreamMatch[2]).toUpperCase();
    const actor = resolveActorContext(request);
    const llmConfig = resolveLlmConfig(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    // Pre-validate tenant scope & order existence so 403/404 return standard JSON HTTP errors
    const detail = await getScopedOrderDetail(env.DB, actor, merchantId, orderId);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (eventName: string, payload: Record<string, unknown>) => {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        };
        try {
          const investigation = await runOrderInvestigationEngine({
            actorName: actor.actorName,
            merchantId,
            orderId,
            detail,
            llmConfig,
            question: String(body.question || ""),
            customSystemPrompt: body.custom_system_prompt
              ? String(body.custom_system_prompt)
              : null,
            onEvent: sendEvent,
          });
          await appendAuditEvent(env.DB, {
            merchantId,
            orderId,
            actor: actor.actorName,
            action: "ai_agent_order_investigated",
            sourceRecordIds: investigation.cited_evidence_ids,
            payload: {
              ai_mode: investigation.ai_mode,
              model: investigation.llm_metadata.model,
              tool_rounds: investigation.llm_metadata.tool_rounds,
              tools_called: investigation.tool_trace.map((t) => t.tool_name),
              root_cause_code: investigation.root_cause_code,
              priority: investigation.priority,
              open_exposure_vnd: investigation.open_exposure_vnd,
              pii_masked: true,
            },
          });

          let approval = null;
          if (body.create_proposal && !investigation.abstained) {
            approval = await createApprovalProposal(
              env.DB,
              actor,
              merchantId,
              orderId,
              investigation.recommended_action_vi,
            );
          }
          sendEvent("complete", { investigation, approval });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Lỗi khi chạy trợ lý AI.";
          sendEvent("error", { message: msg });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        ...CORS_HEADERS,
      },
    });
  }

  // AI 6-Channel Advisory: POST /api/v1/merchants/:merchant_id/advisory
  const advMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/advisory$/);
  if (method === "POST" && advMatch) {
    const merchantId = decodeURIComponent(advMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    const llmConfig = resolveLlmConfig(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;

    const mRow = await d1First(
      env.DB,
      "SELECT summary_json FROM merchants WHERE merchant_id = ?",
      [merchantId],
    );
    if (!mRow) {
      throw new RevGuardHttpError(404, "RESOURCE_NOT_FOUND", `Không tìm thấy cửa hàng '${merchantId}'.`);
    }
    const summary = JSON.parse(String(mRow.summary_json));
    const consents = await listConsentsForMerchant(env.DB, merchantId);
    const vpbankFitConsented = consents.some(
      (c) => c.scope === "VPBANK_PRODUCT_FIT" && c.granted,
    );

    const advisory = await runChannelAdvisoryEngine({
      merchantId,
      summary,
      vpbankFitConsented,
      llmConfig,
      focusQuestion: String(body.focus_question || ""),
    });

    await appendAuditEvent(env.DB, {
      merchantId,
      actor: actor.actorName,
      action: "ai_channel_advisory_generated",
      sourceRecordIds: [merchantId],
      payload: {
        ai_mode: advisory.ai_mode,
        model: advisory.llm_metadata.model,
        vpbank_fit_consented: vpbankFitConsented,
        guardrail_interventions_count: advisory.guardrail_interventions_count,
      },
    });
    return jsonResponse(advisory);
  }

  // Household Store Owner Q&A: POST /api/v1/merchants/:merchant_id/ask-owner
  const askOwnerMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/ask-owner$/);
  if (method === "POST" && askOwnerMatch) {
    const merchantId = decodeURIComponent(askOwnerMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    const llmConfig = resolveLlmConfig(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;

    const [mRow, orderRows] = await Promise.all([
      d1First(env.DB, "SELECT summary_json FROM merchants WHERE merchant_id = ?", [merchantId]),
      d1All(
        env.DB,
        "SELECT summary_json FROM reconciled_orders WHERE merchant_id = ? ORDER BY order_time ASC",
        [merchantId],
      ),
    ]);
    if (!mRow) {
      throw new RevGuardHttpError(404, "RESOURCE_NOT_FOUND", `Không tìm thấy cửa hàng '${merchantId}'.`);
    }
    const summary = JSON.parse(String(mRow.summary_json));
    const allOrders = orderRows.map((r) => JSON.parse(String(r.summary_json)));
    const history = Array.isArray(body.history) ? body.history : [];

    const qa = await runOwnerQaEngine({
      merchantId,
      summary,
      allOrders,
      llmConfig,
      question: String(body.question || ""),
      history,
    });

    await appendAuditEvent(env.DB, {
      merchantId,
      actor: actor.actorName,
      action: "ai_household_owner_qa_answered",
      sourceRecordIds: qa.cited_record_ids.length > 0 ? qa.cited_record_ids : [merchantId],
      payload: {
        ai_mode: qa.ai_mode,
        model: qa.llm_metadata.model,
        question_preview: qa.question.slice(0, 80),
        guardrail_interventions_count: qa.guardrail_interventions_count,
      },
    });
    return jsonResponse(qa);
  }

  // Approvals List & Create: /api/v1/merchants/:merchant_id/approvals
  const apprMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/approvals$/);
  if (apprMatch) {
    const merchantId = decodeURIComponent(apprMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    if (method === "GET") {
      await enforceTenantScope(env.DB, actor, merchantId);
      const items = await listApprovalsForMerchant(env.DB, merchantId);
      return jsonResponse({ merchant_id: merchantId, count: items.length, approvals: items });
    }
    if (method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, any>;
      const record = await createApprovalProposal(
        env.DB,
        actor,
        merchantId,
        String(body.order_id || "").trim().toUpperCase(),
        body.rationale ? String(body.rationale) : null,
      );
      return jsonResponse({ approval: record });
    }
  }

  // Approval Decide: POST /api/v1/merchants/:merchant_id/approvals/:approval_id/decide
  const decideMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/approvals\/([^/]+)\/decide$/);
  if (method === "POST" && decideMatch) {
    const merchantId = decodeURIComponent(decideMatch[1]).toUpperCase();
    const approvalId = decodeURIComponent(decideMatch[2]);
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);

    if (actor.role === "bank_rm" || actor.role === "ops_auditor") {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Chuyên viên ngân hàng và Kiểm toán chỉ có quyền giám sát, không được duyệt chi/sửa sổ của cửa hàng.",
      );
    }

    const row = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [approvalId]);
    if (!row || String(row.merchant_id) !== merchantId) {
      throw new RevGuardHttpError(
        404,
        "RESOURCE_NOT_FOUND",
        `Không tìm thấy hồ sơ phê duyệt '${approvalId}'.`,
      );
    }
    const current = deserializeApproval(row);
    if (["APPROVED", "REJECTED", "CLOSED"].includes(current.status)) {
      throw new RevGuardHttpError(
        409,
        "MAKER_CHECKER_CONFLICT",
        `Hồ sơ '${approvalId}' đã ở trạng thái kết thúc '${current.status}', không thể duyệt lại.`,
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const decision = String(body.decision || "").trim().toLowerCase();
    const signer = String(body.approver_name || actor.actorName).trim();
    if (signer.length < 2) {
      throw new RevGuardHttpError(
        422,
        "DOMAIN_VALIDATION_ERROR",
        "Tên người phê duyệt phải có ít nhất 2 ký tự.",
      );
    }
    const cleanNote = String(body.note || "").trim();
    const now = new Date().toISOString();

    if (decision === "reject") {
      if (!cleanNote) {
        throw new RevGuardHttpError(
          422,
          "DOMAIN_VALIDATION_ERROR",
          "Vui lòng nhập lý do từ chối đề xuất để lưu vết kiểm toán.",
        );
      }
      await d1Run(
        env.DB,
        "UPDATE approvals SET status = ?, reject_reason = ?, updated_at = ? WHERE approval_id = ?",
        ["REJECTED", cleanNote, now, approvalId],
      );
      await appendAuditEvent(env.DB, {
        merchantId,
        orderId: current.order_id,
        actor: signer,
        action: "approval_rejected",
        sourceRecordIds: current.proposal.source_record_ids ?? [],
        payload: { approval_id: approvalId, decision: "reject", comment: cleanNote },
      });
      const updated = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [
        approvalId,
      ]);
      return jsonResponse({ approval: deserializeApproval(updated!) });
    }

    if (current.status === "PENDING") {
      if (current.required_approvers >= 2 && actor.permissions.can_approve_l2) {
        throw new RevGuardHttpError(
          409,
          "MAKER_CHECKER_CONFLICT",
          "Bước 1 (Người lập) phải do Kế toán cửa hàng ký; Chủ cửa hàng chỉ ký Bước 2 (Người duyệt cuối) để bảo đảm nguyên tắc Maker-Checker độc lập (BR-03).",
        );
      }
      const nextStatus =
        current.required_approvers >= 2 ? "AWAITING_SECOND_APPROVER" : "APPROVED";
      await d1Run(
        env.DB,
        "UPDATE approvals SET status = ?, approver_1 = ?, approver_1_at = ?, updated_at = ? WHERE approval_id = ?",
        [nextStatus, signer, now, now, approvalId],
      );
      await appendAuditEvent(env.DB, {
        merchantId,
        orderId: current.order_id,
        actor: signer,
        action:
          nextStatus === "AWAITING_SECOND_APPROVER"
            ? "approval_first_approved"
            : "approval_approved",
        sourceRecordIds: current.proposal.source_record_ids ?? [],
        payload: { approval_id: approvalId, step: 1, status: nextStatus, comment: cleanNote },
      });
      const updated = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [
        approvalId,
      ]);
      return jsonResponse({ approval: deserializeApproval(updated!) });
    }

    const firstSigner = String(current.approver_1 || "").trim();
    if (firstSigner.toLowerCase() === signer.toLowerCase()) {
      await appendAuditEvent(env.DB, {
        merchantId,
        orderId: current.order_id,
        actor: signer,
        action: "maker_checker_self_approval_blocked",
        sourceRecordIds: [approvalId],
        payload: {
          approval_id: approvalId,
          approver_1: firstSigner,
          attempted_approver_2: signer,
        },
      });
      throw new RevGuardHttpError(
        409,
        "MAKER_CHECKER_CONFLICT",
        `Vi phạm kiểm soát 2 cấp (Maker-Checker BR-03): '${signer}' đã duyệt Bước 1 nên KHÔNG ĐƯỢC tự duyệt Bước 2. Vui lòng chuyển sang tài khoản Chủ cửa hàng (Checker) độc lập.`,
      );
    }

    if (!actor.permissions.can_approve_l2) {
      if (!actor.permissions.can_approve_l1) {
        throw new RevGuardHttpError(
          409,
          "MAKER_CHECKER_CONFLICT",
          "Bước 2 (Checker) bắt buộc do Chủ cửa hàng phê duyệt độc lập.",
        );
      }
      // Recovery path: Step 1 was wrongly signed by a Checker (Store Owner), which would
      // deadlock Step 2 under BR-03. Let the Maker re-sign Step 1 and keep AWAITING_SECOND_APPROVER.
      await d1Run(
        env.DB,
        "UPDATE approvals SET status = 'AWAITING_SECOND_APPROVER', approver_1 = ?, approver_1_at = ?, updated_at = ? WHERE approval_id = ?",
        [signer, now, now, approvalId],
      );
      await appendAuditEvent(env.DB, {
        merchantId,
        orderId: current.order_id,
        actor: signer,
        action: "approval_first_reassigned",
        sourceRecordIds: current.proposal.source_record_ids ?? [],
        payload: {
          approval_id: approvalId,
          step: 1,
          status: "AWAITING_SECOND_APPROVER",
          previous_approver_1: firstSigner,
          comment: cleanNote,
        },
      });
      const updated = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [
        approvalId,
      ]);
      return jsonResponse({ approval: deserializeApproval(updated!) });
    }

    await d1Run(
      env.DB,
      "UPDATE approvals SET status = 'APPROVED', approver_2 = ?, approver_2_at = ?, updated_at = ? WHERE approval_id = ?",
      [signer, now, now, approvalId],
    );
    await appendAuditEvent(env.DB, {
      merchantId,
      orderId: current.order_id,
      actor: signer,
      action: "approval_second_approved",
      sourceRecordIds: current.proposal.source_record_ids ?? [],
      payload: {
        approval_id: approvalId,
        step: 2,
        approver_1: firstSigner,
        approver_2: signer,
        comment: cleanNote,
      },
    });
    const updated = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [
      approvalId,
    ]);
    return jsonResponse({ approval: deserializeApproval(updated!) });
  }

  // Approval Close: POST /api/v1/merchants/:merchant_id/approvals/:approval_id/close
  const closeMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/approvals\/([^/]+)\/close$/);
  if (method === "POST" && closeMatch) {
    const merchantId = decodeURIComponent(closeMatch[1]).toUpperCase();
    const approvalId = decodeURIComponent(closeMatch[2]);
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);

    if (!actor.permissions.can_close_case) {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Vai trò hiện tại không có quyền đóng hồ sơ đối soát.",
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const cleanProof = String(body.proof_ref || "").trim();
    if (cleanProof.length < 3) {
      throw new RevGuardHttpError(
        422,
        "DOMAIN_VALIDATION_ERROR",
        "Bắt buộc nhập mã chứng từ thực hiện (proof_ref tối thiểu 3 ký tự, ví dụ BNK-REF-9912) để đóng hồ sơ.",
      );
    }

    const row = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [approvalId]);
    if (!row || String(row.merchant_id) !== merchantId) {
      throw new RevGuardHttpError(
        404,
        "RESOURCE_NOT_FOUND",
        `Không tìm thấy hồ sơ phê duyệt '${approvalId}'.`,
      );
    }
    const current = deserializeApproval(row);
    if (current.status !== "APPROVED") {
      throw new RevGuardHttpError(
        409,
        "MAKER_CHECKER_CONFLICT",
        `Chỉ được đóng hồ sơ khi đã hoàn tất phê duyệt (trạng thái hiện tại: ${current.status}).`,
      );
    }

    const now = new Date().toISOString();
    await d1Run(
      env.DB,
      "UPDATE approvals SET status = 'CLOSED', closure_proof_ref = ?, updated_at = ? WHERE approval_id = ?",
      [cleanProof, now, approvalId],
    );
    await appendAuditEvent(env.DB, {
      merchantId,
      orderId: current.order_id,
      actor: actor.actorName,
      action: "approval_closed",
      sourceRecordIds: [approvalId, cleanProof],
      payload: { approval_id: approvalId, closure_proof_ref: cleanProof },
    });
    const updated = await d1First(env.DB, "SELECT * FROM approvals WHERE approval_id = ?", [
      approvalId,
    ]);
    return jsonResponse({ approval: deserializeApproval(updated!) });
  }

  // Consents Get & Put: /api/v1/merchants/:merchant_id/consents
  const consentMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/consents$/);
  if (consentMatch) {
    const merchantId = decodeURIComponent(consentMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);

    if (method === "GET") {
      await enforceTenantScope(env.DB, actor, merchantId);
      const mRow = await d1First(
        env.DB,
        "SELECT merchant_id FROM merchants WHERE merchant_id = ?",
        [merchantId],
      );
      if (!mRow) {
        throw new RevGuardHttpError(
          404,
          "RESOURCE_NOT_FOUND",
          `Không tìm thấy cửa hàng '${merchantId}'.`,
        );
      }
      return jsonResponse({
        merchant_id: merchantId,
        consents: await listConsentsForMerchant(env.DB, merchantId),
      });
    }

    if (method === "PUT") {
      const body = (await request.json().catch(() => ({}))) as Record<string, any>;
      const scope = String(body.scope || "SME_LENDING_VERIFIED_REVENUE").trim().toUpperCase();
      const granted = Boolean(body.granted);

      if (!actor.permissions.can_toggle_consent) {
        await appendAuditEvent(env.DB, {
          merchantId,
          actor: actor.actorName,
          action: "unauthorized_consent_toggle_blocked",
          ruleVersion: "rbac-v2.0",
          sourceRecordIds: [merchantId, scope],
          payload: { actor_role: actor.role, attempted_granted: granted },
        });
        throw new RevGuardHttpError(
          403,
          "RBAC_PERMISSION_DENIED",
          "Chặn HTTP 403 (BR-09): Chỉ Chủ cửa hàng (merchant_owner) mới có quyền cấp hoặc thu hồi Consent chia sẻ doanh thu xác thực vay vốn SME.",
        );
      }

      await enforceTenantScope(env.DB, actor, merchantId);
      const mRow = await d1First(
        env.DB,
        "SELECT merchant_id FROM merchants WHERE merchant_id = ?",
        [merchantId],
      );
      if (!mRow) {
        throw new RevGuardHttpError(
          404,
          "RESOURCE_NOT_FOUND",
          `Không tìm thấy cửa hàng '${merchantId}'.`,
        );
      }

      const now = new Date().toISOString();
      const revokedAt = granted ? null : now;
      await d1Run(
        env.DB,
        "INSERT INTO consents (merchant_id, scope, granted, granted_by, updated_at, revoked_at) VALUES (?,?,?,?,?,?) ON CONFLICT(merchant_id, scope) DO UPDATE SET granted = excluded.granted, granted_by = excluded.granted_by, updated_at = excluded.updated_at, revoked_at = excluded.revoked_at",
        [merchantId, scope, granted ? 1 : 0, actor.actorName, now, revokedAt],
      );
      await appendAuditEvent(env.DB, {
        merchantId,
        actor: actor.actorName,
        action: granted ? "consent_granted" : "consent_revoked",
        ruleVersion: "rbac-v2.0",
        sourceRecordIds: [merchantId, scope],
        payload: { scope, granted },
      });

      return jsonResponse({
        consent: {
          merchant_id: merchantId,
          scope,
          granted,
          granted_by: actor.actorName,
          updated_at: now,
          revoked_at: revokedAt,
        },
      });
    }
  }

  // Audit Events: GET /api/v1/merchants/:merchant_id/audit-events
  const auditMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/audit-events$/);
  if (method === "GET" && auditMatch) {
    const merchantId = decodeURIComponent(auditMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    const orderId = url.searchParams.get("order_id");
    const limitRaw = Number.parseInt(url.searchParams.get("limit") || "80", 10);
    const limit = Number.isNaN(limitRaw) ? 80 : Math.max(1, Math.min(300, limitRaw));
    const events = await listAuditEvents(env.DB, merchantId, orderId, limit);
    return jsonResponse({ merchant_id: merchantId, count: events.length, events });
  }

  // Batch CSV / XLSX Ingest: POST /api/v1/merchants/:merchant_id/ingest
  const ingestMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/ingest$/);
  if (method === "POST" && ingestMatch) {
    const merchantId = decodeURIComponent(ingestMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    if (!actor.permissions.can_upload) {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Vai trò hiện tại không có quyền tải lên tệp giao dịch.",
      );
    }

    const mRow = await d1First(
      env.DB,
      "SELECT summary_json FROM merchants WHERE merchant_id = ?",
      [merchantId],
    );
    if (!mRow) {
      throw new RevGuardHttpError(
        404,
        "RESOURCE_NOT_FOUND",
        `Không tìm thấy cửa hàng '${merchantId}'.`,
      );
    }
    const merchantSummary = JSON.parse(String(mRow.summary_json));

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new RevGuardHttpError(422, "DOMAIN_VALIDATION_ERROR", "Vui lòng chọn tệp .csv hoặc .xlsx.");
    }
    const filename = fileEntry.name || "upload.csv";
    const lowerName = filename.trim().toLowerCase();
    let rawRows: Record<string, string>[] = [];

    try {
      if (lowerName.endsWith(".csv")) {
        rawRows = parseCsvRows(await fileEntry.text());
      } else if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xlsm")) {
        rawRows = await parseXlsxBytes(await fileEntry.arrayBuffer());
      } else {
        throw new RevGuardHttpError(
          422,
          "DOMAIN_VALIDATION_ERROR",
          "Chỉ hỗ trợ định dạng tệp .csv hoặc .xlsx.",
        );
      }
    } catch (err) {
      if (err instanceof RevGuardHttpError) throw err;
      throw new RevGuardHttpError(
        422,
        "DOMAIN_VALIDATION_ERROR",
        err instanceof Error ? err.message : "Không thể phân tích tệp tải lên.",
      );
    }

    if (rawRows.length === 0) {
      throw new RevGuardHttpError(
        422,
        "DOMAIN_VALIDATION_ERROR",
        "Tệp tải lên không có dòng dữ liệu giao dịch nào.",
      );
    }

    const asOf = "2026-12-02";
    const ingestedSummaries: Record<string, any>[] = [];
    let totalExposure = 0;

    for (let idx = 0; idx < rawRows.length; idx += 1) {
      const row = rawRows[idx];
      const mapped: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        const normK = k.trim().toLowerCase().replace(/[\s-]+/g, "_");
        const alias = HEADER_ALIASES[normK];
        if (alias) mapped[alias] = v;
      }

      const oid = (mapped.order_id || `ORD-UPL-${shortHex(5)}`).trim().toUpperCase();
      const chRaw = (mapped.channel || "cod").trim().toLowerCase();
      const [chCode, methodCode, chGroup, feeBps, fixedFee, slaDays] =
        CHANNEL_MAP[chRaw] ?? CHANNEL_MAP.cod;
      const provider = (mapped.provider_code || methodCode).trim().toUpperCase();
      const extRef = (mapped.channel_order_ref || `UPL-${oid}`).trim();
      const { date: baseDate, isoTs } = btcBaseDate(mapped.order_time || "2026-11-25 10:00:00", 17);
      const payable = asIntVnd(mapped.customer_payable_vnd || 0);
      if (payable <= 0) {
        throw new RevGuardHttpError(
          422,
          "DOMAIN_VALIDATION_ERROR",
          `Dòng ${idx + 1} (${oid}): giá trị đơn hàng phải > 0 VND.`,
        );
      }

      const hasActual = Boolean(
        mapped.actual_received_vnd !== undefined && mapped.actual_received_vnd.trim() !== "",
      );
      const actualVnd = hasActual ? asIntVnd(mapped.actual_received_vnd) : 0;
      const feeVnd = roundBpsVnd(payable, feeBps) + fixedFee;
      const expectedNet = payable - feeVnd;
      const expDate = addBusinessDaysVn(baseDate, slaDays);
      const graceDate = addBusinessDaysVn(expDate, 1);
      const inGrace = asOf <= graceDate;
      const overdueDays = inGrace ? 0 : daysBetween(asOf, graceDate);

      let rcCode = "NONE";
      let rcVi = "Khớp đầy đủ theo hợp đồng";
      let prio = "P4";
      let isExc = false;
      let exposure = 0;

      if (actualVnd === expectedNet) {
        // matched
      } else if (actualVnd === 0 && inGrace) {
        rcCode = "IN_TRANSIT";
        rcVi = "Trong hạn quyết toán SLA / sau giờ cut-off 17:00";
      } else if (actualVnd === 0 && methodCode === "COD") {
        rcCode = "COD_NOT_REMITTED";
        rcVi = "Quá hạn nộp tiền thu hộ COD";
        prio = "P1";
        isExc = true;
        exposure = expectedNet;
      } else if (actualVnd === 0) {
        rcCode = "SETTLEMENT_LATE";
        rcVi = "Đối tác chậm quyết toán quá hạn SLA";
        prio = "P2";
        isExc = true;
        exposure = expectedNet;
      } else if (actualVnd < expectedNet) {
        rcCode = "FEE_OVERCHARGE";
        rcVi = "Thu phí vượt biểu phí hợp đồng";
        prio = "P2";
        isExc = true;
        exposure = expectedNet - actualVnd;
      } else {
        rcCode = "DUPLICATE_CAPTURE";
        rcVi = "Thu trùng giao dịch / giữ thừa tiền khách";
        prio = "P0";
        isExc = true;
        exposure = expectedNet - actualVnd;
      }

      const reqTwo = Math.abs(exposure) > MAKER_CHECKER_THRESHOLD_VND || prio === "P0";
      const contractId = `CTR-UPL-${methodCode}`;
      const payId = `PAY-UPL-${oid.slice(-5)}`;
      const shpId = methodCode === "COD" ? `SHP-UPL-${oid.slice(-5)}` : null;
      const bnkId = actualVnd > 0 ? `BNK-UPL-${oid.slice(-5)}` : null;
      const evIds = [oid, contractId, payId];
      if (shpId) evIds.push(shpId);
      if (bnkId) evIds.push(bnkId);

      const vatRegistered = Boolean(merchantSummary.vat_registered);
      const vatRateBps = vatRegistered ? 800 : 0;
      const vatAmount = vatRegistered
        ? Math.floor((payable * vatRateBps + 5400) / (10000 + vatRateBps))
        : 0;

      const summary = {
        order_id: oid,
        merchant_id: merchantId,
        merchant_name: merchantSummary.merchant_name,
        channel_code: chCode,
        channel_group: chGroup,
        channel_group_vi: CHANNEL_GROUP_VI[chGroup],
        method_code: methodCode,
        provider_code: provider,
        channel_order_ref: extRef,
        order_time: isoTs,
        fulfillment_status: "delivered",
        oms_payment_status: "paid",
        gmv_vnd: payable,
        customer_payable_vnd: payable,
        contractual_net_vnd: expectedNet,
        actual_received_vnd: actualVnd,
        open_exposure_vnd: exposure,
        vat_registered: vatRegistered,
        vat_rate_bps: vatRateBps,
        vat_base_vnd: vatRegistered ? payable : 0,
        vat_amount_vnd: vatAmount,
        expected_payout_date: expDate,
        grace_limit_date: graceDate,
        overdue_days: overdueDays,
        aging_bucket: isExc && overdueDays <= 7 ? "0-7d" : isExc ? "31-60d" : "clean",
        root_cause_code: rcCode,
        root_cause_name_vi: rcVi,
        root_cause_definition_vi: `Đối soát lô tải lên từ tệp ${filename}.`,
        default_action_vi: !isExc
          ? "Không mở khiếu nại, chờ hết hạn SLA"
          : "Đối chiếu chứng từ với đối tác thu hộ",
        loss_stage: isExc ? "settlement" : "none",
        default_owner: "merchant_finance",
        default_owner_vi: "Kế toán cửa hàng",
        is_exception: isExc,
        priority: prio,
        is_customer_money: prio === "P0",
        is_book_change: false,
        requires_two_approvers: reqTwo,
        assumed_card_rail: false,
        contract_id: contractId,
        breakdown: {
          seller_basis_vnd: payable,
          customer_payable_vnd: payable,
          discount_platform_vnd: 0,
          shipping_customer_vnd: 0,
          shipping_merchant_vnd: 0,
          processing_fee_vnd: feeVnd,
          commission_vnd: 0,
          withholding_vnd: 0,
          contractual_net_vnd: expectedNet,
        },
        evidence_ids: evIds,
        transfer_candidates: [],
        buyer_masked: {
          name: maskName("Khách tải lên"),
          phone: maskPhone("0900001234"),
          city: merchantSummary.city,
        },
      };

      const detail = {
        summary,
        money_timeline: [
          {
            step: 1,
            title: "Đơn hàng tải lên",
            status: "ok",
            amount_vnd: payable,
            detail: `${chCode} · ${extRef}`,
          },
          {
            step: 2,
            title: "Cổng / Đối tác",
            status: "ok",
            amount_vnd: payable,
            detail: `${provider} (${payId})`,
          },
          {
            step: 3,
            title: "Quyết toán kỳ vọng",
            status: isExc ? "danger" : "info",
            amount_vnd: actualVnd,
            detail: `Hạn ${expDate} (cut-off 17:00)`,
          },
          {
            step: 4,
            title: "Sao kê thực nhận",
            status: isExc ? "danger" : "ok",
            amount_vnd: actualVnd,
            detail: `Thực nhận ${actualVnd} VND`,
          },
          {
            step: 5,
            title: "Sổ kế toán",
            status: "ok",
            amount_vnd: 0,
            detail: `Tệp nguồn: ${filename}`,
          },
        ],
        items: [
          {
            sku: "SKU-UPLOAD",
            product_name: `Đơn nhập từ ${filename}`,
            qty: 1,
            unit_price_vnd: payable,
            line_amount_vnd: payable,
          },
        ],
        contract: {
          contract_id: contractId,
          provider_code: provider,
          method_code: methodCode,
          percent_bps: feeBps,
          fixed_fee_vnd: fixedFee,
          cutoff_hour: 17,
          sla_business_days: slaDays,
        },
        payments: [
          {
            payment_id: payId,
            provider_code: provider,
            method_code: methodCode,
            provider_txn_id: extRef,
            provider_order_ref: extRef,
            status: "success",
            amount_vnd: payable,
            fee_vnd: feeVnd,
            net_vnd: expectedNet,
            completed_at: isoTs,
            payer_masked: maskName("Khách lẻ"),
          },
        ],
        settlements: [],
        settlement_lines: [],
        bank_lines: bnkId
          ? [
              {
                statement_line_id: bnkId,
                booking_date: expDate,
                amount_vnd: actualVnd,
                direction: "credit",
                end_to_end_id: extRef,
                description: `Ghi có ${provider} · ${oid} (tệp ${filename})`,
              },
            ]
          : [],
        cod_shipment: shpId
          ? {
              shipment_id: shpId,
              carrier_code: provider,
              waybill_no: extRef,
              delivery_status: "delivered",
              cod_amount_vnd: payable,
              expected_remit_date: expDate,
              remit_status: actualVnd >= expectedNet ? "remitted" : "pending",
            }
          : null,
        refunds: [],
        cash_shortage: null,
        ar_subledger: { open_ar_vnd: exposure },
        gl_entries: [],
        ops_tickets: [],
        mapping_issue: null,
      };

      await d1Run(
        env.DB,
        "INSERT INTO reconciled_orders (order_id, merchant_id, priority, priority_rank, is_exception, root_cause_code, root_cause_name_vi, channel_code, channel_group, channel_group_vi, method_code, provider_code, channel_order_ref, order_time, gmv_vnd, customer_payable_vnd, contractual_net_vnd, actual_received_vnd, open_exposure_vnd, expected_payout_date, grace_limit_date, overdue_days, aging_bucket, requires_two_approvers, contract_id, summary_json, detail_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET priority = excluded.priority, priority_rank = excluded.priority_rank, is_exception = excluded.is_exception, root_cause_code = excluded.root_cause_code, root_cause_name_vi = excluded.root_cause_name_vi, contractual_net_vnd = excluded.contractual_net_vnd, actual_received_vnd = excluded.actual_received_vnd, open_exposure_vnd = excluded.open_exposure_vnd, summary_json = excluded.summary_json, detail_json = excluded.detail_json",
        [
          summary.order_id,
          summary.merchant_id,
          summary.priority,
          PRIORITY_RANK[summary.priority] ?? 4,
          summary.is_exception ? 1 : 0,
          summary.root_cause_code,
          summary.root_cause_name_vi,
          summary.channel_code,
          summary.channel_group,
          summary.channel_group_vi,
          summary.method_code,
          summary.provider_code,
          summary.channel_order_ref,
          summary.order_time,
          summary.gmv_vnd,
          summary.customer_payable_vnd,
          summary.contractual_net_vnd,
          summary.actual_received_vnd,
          summary.open_exposure_vnd,
          summary.expected_payout_date,
          summary.grace_limit_date,
          summary.overdue_days,
          summary.aging_bucket,
          summary.requires_two_approvers ? 1 : 0,
          summary.contract_id,
          JSON.stringify(summary),
          JSON.stringify(detail),
        ],
      );

      ingestedSummaries.push(summary);
      totalExposure += Math.abs(exposure);
    }

    const batchId = `BAT-${shortHex(8)}`;
    const now = new Date().toISOString();
    await d1Run(
      env.DB,
      "INSERT INTO ingested_batches (batch_id, merchant_id, filename, row_count, total_exposure_vnd, orders_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)",
      [
        batchId,
        merchantId,
        filename,
        ingestedSummaries.length,
        totalExposure,
        JSON.stringify(ingestedSummaries),
        actor.actorName,
        now,
      ],
    );
    await appendAuditEvent(env.DB, {
      merchantId,
      actor: actor.actorName,
      action: "batch_file_ingested",
      sourceRecordIds: [batchId, ...ingestedSummaries.slice(0, 10).map((s) => String(s.order_id))],
      payload: {
        batch_id: batchId,
        filename,
        row_count: ingestedSummaries.length,
        exception_count: ingestedSummaries.filter((s) => Boolean(s.is_exception)).length,
        total_exposure_vnd: totalExposure,
      },
    });

    return jsonResponse({
      batch_id: batchId,
      merchant_id: merchantId,
      filename,
      ingested_count: ingestedSummaries.length,
      exception_count: ingestedSummaries.filter((s) => Boolean(s.is_exception)).length,
      clean_or_wait_count: ingestedSummaries.filter((s) => !s.is_exception).length,
      total_exposure_vnd: totalExposure,
      orders: ingestedSummaries,
    });
  }

  // Clear uploaded trial orders: DELETE /api/v1/merchants/:merchant_id/uploaded-orders
  const clearUploadsMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/uploaded-orders$/);
  if (method === "DELETE" && clearUploadsMatch) {
    const merchantId = decodeURIComponent(clearUploadsMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    if (!actor.permissions.can_upload) {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Vai trò hiện tại không có quyền dọn lô tải thử.",
      );
    }
    const cntRow = await d1First(
      env.DB,
      "SELECT COUNT(*) AS cnt FROM reconciled_orders WHERE merchant_id = ? AND (order_id LIKE 'ORD-UPL-%' OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%')",
      [merchantId],
    );
    const removed = Number(cntRow?.cnt ?? 0);
    if (removed > 0) {
      await d1Run(
        env.DB,
        "DELETE FROM reconciled_orders WHERE merchant_id = ? AND (order_id LIKE 'ORD-UPL-%' OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%')",
        [merchantId],
      );
      await appendAuditEvent(env.DB, {
        merchantId,
        actor: actor.actorName,
        action: "uploaded_trial_orders_cleared",
        sourceRecordIds: [merchantId],
        payload: { removed_count: removed },
      });
    }
    return jsonResponse({ merchant_id: merchantId, removed_count: removed });
  }

  // Multi-File BTC Dataset Bundle Ingest: POST /api/v1/merchants/:merchant_id/ingest-bundle
  const bundleMatch = path.match(/^\/api\/v1\/merchants\/([^/]+)\/ingest-bundle$/);
  if (method === "POST" && bundleMatch) {
    const merchantId = decodeURIComponent(bundleMatch[1]).toUpperCase();
    const actor = resolveActorContext(request);
    await enforceTenantScope(env.DB, actor, merchantId);
    if (!actor.permissions.can_upload) {
      throw new RevGuardHttpError(
        403,
        "RBAC_PERMISSION_DENIED",
        "Vai trò hiện tại không có quyền nạp bộ dữ liệu BTC.",
      );
    }
    const formData = await request.formData();
    const entries = formData.getAll("files");
    const receivedNames: string[] = [];
    const fileStats: Array<{ filename: string; table: string; rows: number }> = [];
    let hasSqlite = false;
    let hasSalesOrders = false;

    for (const entry of entries) {
      if (!(entry instanceof File)) continue;
      const rawBase = (entry.name || "").replace(/\\/g, "/").split("/").pop()?.trim() || "";
      const isGzip = rawBase.toLowerCase().endsWith(".csv.gz");
      const baseName = isGzip ? rawBase.slice(0, -3) : rawBase;
      const lower = baseName.toLowerCase();
      if (lower.endsWith(".sqlite") || lower.endsWith(".db")) {
        hasSqlite = true;
        receivedNames.push(baseName);
      } else if (BTC_CSV_TO_TABLE[lower]) {
        if (lower === "sales_orders.csv") hasSalesOrders = true;
        receivedNames.push(baseName);
        let text = "";
        if (isGzip && typeof DecompressionStream !== "undefined") {
          const decompressed = entry.stream().pipeThrough(new DecompressionStream("gzip"));
          text = await new Response(decompressed).text();
        } else {
          text = await entry.text();
        }
        const lineCount = Math.max(0, text.trim().split(/\r?\n/).length - 1);
        fileStats.push({ filename: baseName, table: BTC_CSV_TO_TABLE[lower], rows: lineCount });
      }
    }

    if (!hasSqlite && !hasSalesOrders) {
      throw new RevGuardHttpError(
        422,
        "DOMAIN_VALIDATION_ERROR",
        "Chưa thấy file 'sales_orders.csv' hoặc 'revenue_assurance.sqlite' trong thư mục vừa chọn.",
      );
    }

    await d1Run(
      env.DB,
      "DELETE FROM reconciled_orders WHERE order_id LIKE 'ORD-UPL-%' OR order_id LIKE 'ORD-XLSX-%' OR contract_id LIKE 'CTR-UPL-%'",
    );

    const [mCntRow, oCntRow, eCntRow] = await Promise.all([
      d1First(env.DB, "SELECT COUNT(*) AS cnt FROM merchants"),
      d1First(env.DB, "SELECT COUNT(*) AS cnt FROM reconciled_orders"),
      d1First(env.DB, "SELECT COUNT(*) AS cnt FROM reconciled_orders WHERE is_exception = 1"),
    ]);

    const batchId = `BTC-${shortHex(8)}`;
    await appendAuditEvent(env.DB, {
      merchantId,
      actor: actor.actorName,
      action: "btc_bundle_ingested",
      sourceRecordIds: [batchId, ...receivedNames.slice(0, 10)],
      payload: {
        batch_id: batchId,
        file_count: receivedNames.length,
        total_merchants: Number(mCntRow?.cnt ?? 40),
        total_orders: Number(oCntRow?.cnt ?? 2400),
      },
    });

    const wsReq = new Request(new URL(`/api/v1/merchants/${merchantId}/workspace`, request.url), {
      method: "GET",
      headers: request.headers,
    });
    const wsResp = await handleApiRequest(wsReq, env);
    const workspace = await wsResp.json();

    return jsonResponse({
      batch_id: batchId,
      mode: "btc_bundle",
      files_received: Array.from(new Set(receivedNames)).sort(),
      file_stats: fileStats,
      total_merchants: Number(mCntRow?.cnt ?? 40),
      total_orders: Number(oCntRow?.cnt ?? 2400),
      total_exceptions: Number(eCntRow?.cnt ?? 0),
      merchant_id: merchantId,
      workspace,
    });
  }

  throw new RevGuardHttpError(404, "RESOURCE_NOT_FOUND", `Không tìm thấy API endpoint '${path}'.`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    // Delegate the whole v1 API when configured, so consent, evidence and audit share one DB.
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const origin = env.REVGUARD_API_ORIGIN || (local ? "http://127.0.0.1:8000" : "");
    if (p.startsWith("/api/v1/") && origin) {
      try {
        const target = new URL(origin);
        if (target.origin === url.origin) throw new Error("Recursive API binding");
        target.pathname = p;
        target.search = url.search;
        const upstream = new Request(target.toString(), request);
        upstream.headers.delete("Host");
        return await fetch(upstream, { redirect: "manual" });
      } catch {
        return jsonResponse({ detail: "FastAPI is unavailable. Check REVGUARD_API_ORIGIN." }, 503);
      }
    }
    if (
      p.startsWith("/api/") ||
      p === "/health" ||
      p === "/docs" ||
      p === "/openapi.json"
    ) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        if (err instanceof RevGuardHttpError) {
          return jsonResponse(
            {
              detail: err.message,
              error: {
                code: err.errorCode,
                message: err.message,
                details: err.details,
              },
            },
            err.statusCode,
          );
        }
        const message = err instanceof Error ? err.message : "Internal edge worker error";
        return jsonResponse(
          {
            detail: message,
            error: {
              code: "INTERNAL_SERVER_ERROR",
              message,
              details: {},
            },
          },
          500,
        );
      }
    }
    return env.ASSETS.fetch(request);
  },
};

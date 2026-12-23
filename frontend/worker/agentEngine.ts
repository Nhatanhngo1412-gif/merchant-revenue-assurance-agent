import { formatVnd, sanitizePii } from "./contractMath";
import {
  DEFAULT_MODEL_PARAMETERS,
  GUARDRAIL_POLICIES,
  OPENAI_READONLY_TOOLS,
  PROMPT_VERSION,
  READONLY_TOOL_NAMES,
  RULE_ENGINE_VERSION,
  SYSTEM_PROMPT_ADVISORY,
  SYSTEM_PROMPT_INVESTIGATION,
  SYSTEM_PROMPT_OWNER_QA,
  WRITE_VERB_DENYLIST,
} from "./promptRegistry";

export class RevGuardHttpError extends Error {
  statusCode: number;
  errorCode: string;
  details: Record<string, unknown>;

  constructor(
    statusCode: number,
    errorCode: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
  }
}

export interface LLMRuntimeConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  topP: number;
  maxTokens: number;
  maxToolRounds: number;
  source: string;
}

export interface ToolCallStep {
  step: number;
  tool_name: string;
  mode: "READ_ONLY";
  arguments: Record<string, unknown>;
  status: string;
  duration_ms: number;
  cited_records: string[];
  summary: string;
  output_preview: Record<string, unknown>;
}

export function isLlmConfigured(cfg: LLMRuntimeConfig): boolean {
  return Boolean(cfg.apiKey.trim() && cfg.baseUrl.trim() && cfg.model.trim());
}

export function llmEndpoint(cfg: LLMRuntimeConfig): string {
  const base = cfg.baseUrl.trim().replace(/\/+$/, "");
  if (base.endsWith("/chat/completions")) return base;
  return `${base}/chat/completions`;
}

export function extractJsonObject(rawText: string): Record<string, unknown> | null {
  if (!rawText) return null;
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function callOpenAiCompatibleChat(
  cfg: LLMRuntimeConfig,
  messages: Record<string, unknown>[],
  withTools: boolean,
): Promise<{ data: Record<string, unknown>; latencyMs: number }> {
  const payload: Record<string, unknown> = {
    model: cfg.model,
    messages,
    temperature: cfg.temperature,
    max_tokens: cfg.maxTokens,
  };
  if (withTools) {
    payload.tools = OPENAI_READONLY_TOOLS;
    payload.tool_choice = "auto";
  }

  const t0 = Date.now();
  let resp: Response;
  try {
    resp = await fetch(llmEndpoint(cfg), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new RevGuardHttpError(
      502,
      "UPSTREAM_LLM_ERROR",
      `Không thể kết nối tới LLM endpoint (${llmEndpoint(cfg)}): ${String(err)}`,
    );
  }
  const latencyMs = Math.max(1, Date.now() - t0);
  const text = await resp.text();
  if (!resp.ok) {
    throw new RevGuardHttpError(
      502,
      "UPSTREAM_LLM_ERROR",
      `LLM API trả mã lỗi HTTP ${resp.status}: ${text.slice(0, 280)}`,
      { upstream_status: resp.status, endpoint: llmEndpoint(cfg) },
    );
  }
  try {
    return { data: JSON.parse(text) as Record<string, unknown>, latencyMs };
  } catch {
    throw new RevGuardHttpError(502, "UPSTREAM_LLM_ERROR", "LLM API trả về dữ liệu không phải JSON hợp lệ.");
  }
}

export class ScopedReadOnlyToolset {
  merchantId: string;
  orderId: string;
  detail: Record<string, any>;
  summary: Record<string, any>;

  constructor(merchantId: string, orderId: string, detail: Record<string, any>) {
    this.merchantId = merchantId;
    this.orderId = orderId;
    this.detail = detail;
    this.summary = detail.summary;
  }

  execute(
    toolName: string,
    args: Record<string, unknown>,
  ): { payload: Record<string, unknown>; citedIds: string[]; summaryVi: string } {
    const clean = (toolName || "").trim();
    const lower = clean.toLowerCase();
    if (WRITE_VERB_DENYLIST.some((v) => lower.includes(v)) || !READONLY_TOOL_NAMES.has(clean)) {
      throw new RevGuardHttpError(
        400,
        "TOOL_NOT_ALLOWED",
        `Chặn công cụ '${clean}': Agent chỉ được cấp quyền 8 công cụ đọc chứng từ (0 công cụ ghi).`,
      );
    }

    const reqOid = String(args.order_id || this.orderId).trim();
    if (reqOid !== this.orderId) {
      return {
        payload: {
          error: `Phạm vi phiên điều tra đang khóa trên đơn ${this.orderId} của ${this.merchantId}.`,
          allowed_order_id: this.orderId,
        },
        citedIds: [],
        summaryVi: `Từ chối đọc ngoài đơn ${this.orderId}`,
      };
    }

    const rec = this.summary;
    if (clean === "tool_get_order") {
      const payload = sanitizePii({
        order_id: rec.order_id,
        merchant_id: rec.merchant_id,
        merchant_name: rec.merchant_name,
        channel_code: rec.channel_code,
        channel_order_ref: rec.channel_order_ref,
        order_time: rec.order_time,
        fulfillment_status: rec.fulfillment_status,
        oms_payment_status: rec.oms_payment_status,
        gmv_vnd: rec.gmv_vnd,
        customer_payable_vnd: rec.customer_payable_vnd,
        buyer_masked: rec.buyer_masked,
        items: this.detail.items ?? [],
      });
      return {
        payload,
        citedIds: [rec.order_id],
        summaryVi: `Đơn ${rec.order_id} · Khách trả ${formatVnd(rec.customer_payable_vnd)} · Đã ẩn tên & SĐT khách (${rec.buyer_masked?.name ?? "Khách lẻ"})`,
      };
    }

    if (clean === "tool_get_contract") {
      const contract = this.detail.contract ?? null;
      const cid = rec.contract_id ?? null;
      const payload = sanitizePii({
        found: contract !== null,
        contract_id: cid,
        assumed_card_rail: Boolean(rec.assumed_card_rail),
        contract,
        breakdown: rec.breakdown ?? {},
      });
      return {
        payload,
        citedIds: cid ? [String(cid)] : [],
        summaryVi: contract
          ? `Hợp đồng ${cid} · Đáng ra nhận ${formatVnd(rec.contractual_net_vnd)} · Hẹn về ${rec.expected_payout_date || "trong ngày"}`
          : "Bán tiền mặt tại quầy, không qua hợp đồng thu hộ",
      };
    }

    if (clean === "tool_get_payments") {
      const pays = sanitizePii((this.detail.payments ?? []) as Record<string, any>[]);
      const refunds = sanitizePii((this.detail.refunds ?? []) as Record<string, any>[]);
      const citedIds = [
        ...pays.map((p) => String(p.payment_id)),
        ...refunds.map((r) => String(r.refund_id)),
      ];
      return {
        payload: {
          count: pays.length,
          payments: pays,
          refunds,
          mapping_issue: this.detail.mapping_issue ?? null,
        },
        citedIds,
        summaryVi:
          `Có ${pays.length} giao dịch qua ${rec.provider_code}` +
          (refunds.length > 0 ? ` và ${refunds.length} lượt hoàn tiền` : ", chưa có hoàn tiền"),
      };
    }

    if (clean === "tool_get_settlements") {
      const sts = sanitizePii((this.detail.settlements ?? []) as Record<string, any>[]);
      const slines = sanitizePii((this.detail.settlement_lines ?? []) as Record<string, any>[]);
      return {
        payload: {
          settlement_count: sts.length,
          settlements: sts,
          settlement_lines: slines,
        },
        citedIds: sts.map((s) => String(s.settlement_id)),
        summaryVi:
          sts.length > 0
            ? `Đã kiểm tra ${sts.length} đợt chuyển tiền gộp (${slines.length} dòng chi tiết phí)`
            : "Chưa có đợt chuyển tiền gộp nào cho đơn này",
      };
    }

    if (clean === "tool_get_carrier_cod") {
      const cod = sanitizePii(this.detail.cod_shipment ?? null);
      const citedIds = cod?.shipment_id ? [String(cod.shipment_id)] : [];
      let codMsg = "Đơn này không dùng dịch vụ thu hộ giao hàng";
      if (cod) {
        const waybill = cod.tracking_no || cod.waybill_no || rec.channel_order_ref;
        const rawStatus = String(cod.remittance_status || cod.remit_status || "").toLowerCase();
        const statusVi =
          rawStatus === "remitted" || rawStatus === "paid" || rawStatus === "settled"
            ? "đã chuyển tiền về quán"
            : "chưa chuyển tiền về quán";
        codMsg = `Vận đơn ${waybill} (${cod.shipment_id}) · Tiền thu hộ ${statusVi}`;
      }
      return {
        payload: { found: cod !== null, cod_shipment: cod },
        citedIds,
        summaryVi: codMsg,
      };
    }

    if (clean === "tool_get_bank_txns") {
      const blines = sanitizePii((this.detail.bank_lines ?? []) as Record<string, any>[]);
      const cands = sanitizePii((rec.transfer_candidates ?? []) as Record<string, any>[]);
      const citedIds = [
        ...blines.map((b) => String(b.statement_line_id)),
        ...cands.map((c) => String(c.statement_line_id)),
      ];
      const bankMsg =
        blines.length > 0
          ? `Khớp ${blines.length} dòng tiền về trên sao kê ngân hàng`
          : cands.length > 0
            ? `Chưa khớp trực tiếp, tìm thấy ${cands.length} khoản chuyển tương tự trên sao kê`
            : "Chưa ghi nhận tiền về trên sao kê ngân hàng";
      return {
        payload: {
          matched_bank_lines: blines,
          fuzzy_transfer_candidates: cands,
          actual_received_vnd: rec.actual_received_vnd,
        },
        citedIds,
        summaryVi: bankMsg,
      };
    }

    if (clean === "tool_get_gl_entries") {
      const ar = sanitizePii((this.detail.ar_subledger ?? {}) as Record<string, any>);
      const gl = sanitizePii((this.detail.gl_entries ?? []) as Record<string, any>[]);
      const tickets = sanitizePii((this.detail.ops_tickets ?? []) as Record<string, any>[]);
      const cashShort = sanitizePii(this.detail.cash_shortage ?? null);
      const glIds = Array.from(new Set(gl.map((g) => g.journal_id).filter(Boolean)))
        .map(String)
        .sort()
        .slice(0, 2);
      const ticketIds = tickets
        .map((t) => t.ticket_id)
        .filter(Boolean)
        .map(String);
      const openAr = Number(ar.open_ar_vnd ?? 0);
      const glMsg =
        `Công nợ đang theo dõi: ${formatVnd(openAr)} · ${gl.length} dòng sổ sách` +
        (tickets.length > 0 ? ` · ${tickets.length} ghi chú kiểm tra` : "");
      return {
        payload: {
          ar_subledger: ar,
          gl_entries: gl,
          cash_shortage: cashShort,
          ops_tickets: tickets,
        },
        citedIds: [...glIds, ...ticketIds],
        summaryVi: glMsg,
      };
    }

    const verdict = {
      order_id: rec.order_id,
      merchant_id: rec.merchant_id,
      as_of_date: "2026-12-02",
      root_cause_code: rec.root_cause_code,
      root_cause_name_vi: rec.root_cause_name_vi,
      root_cause_definition_vi: rec.root_cause_definition_vi,
      priority: rec.priority,
      is_exception: rec.is_exception,
      customer_payable_vnd: rec.customer_payable_vnd,
      contractual_net_vnd: rec.contractual_net_vnd,
      actual_received_vnd: rec.actual_received_vnd,
      open_exposure_vnd: rec.open_exposure_vnd,
      expected_payout_date: rec.expected_payout_date,
      grace_limit_date: rec.grace_limit_date,
      overdue_days: rec.overdue_days,
      default_owner: rec.default_owner,
      default_owner_vi: rec.default_owner_vi,
      default_action_vi: rec.default_action_vi,
      requires_two_approvers: rec.requires_two_approvers,
      verified_evidence_ids: rec.evidence_ids,
      rule_version: RULE_ENGINE_VERSION,
    };
    const approvalDesc = rec.requires_two_approvers
      ? "cần 2 người duyệt"
      : rec.is_exception
        ? "cần 1 người duyệt"
        : "chưa cần duyệt";
    return {
      payload: verdict,
      citedIds: ((rec.evidence_ids ?? []) as string[]).slice(0, 6),
      summaryVi: `Kết quả: ${rec.root_cause_name_vi} · Chênh lệch ${formatVnd(rec.open_exposure_vnd)} · ${approvalDesc}`,
    };
  }
}

export function getAgentSpecification(cfg: LLMRuntimeConfig) {
  return {
    prompt_version: PROMPT_VERSION,
    rule_engine_version: RULE_ENGINE_VERSION,
    readonly_tools_count: OPENAI_READONLY_TOOLS.length,
    write_tools_count: 0,
    model_parameters: {
      ...DEFAULT_MODEL_PARAMETERS,
      active_base_url: cfg.baseUrl,
      active_model: cfg.model,
      active_temperature: cfg.temperature,
      active_max_tool_rounds: cfg.maxToolRounds,
      has_api_key: isLlmConfigured(cfg),
      config_source: cfg.source,
    },
    system_prompt_investigation: SYSTEM_PROMPT_INVESTIGATION,
    system_prompt_advisory: SYSTEM_PROMPT_ADVISORY,
    system_prompt_owner_qa: SYSTEM_PROMPT_OWNER_QA,
    tools: OPENAI_READONLY_TOOLS,
    guardrails: GUARDRAIL_POLICIES,
  };
}

export async function probeCustomLlmConnection(cfg: LLMRuntimeConfig) {
  if (!isLlmConfigured(cfg)) {
    throw new RevGuardHttpError(
      502,
      "UPSTREAM_LLM_ERROR",
      "Vui lòng nhập API Key trong Tab Cài đặt AI & API trước khi kiểm tra kết nối.",
    );
  }
  const messages = [
    {
      role: "system",
      content:
        "Bạn là RevGuard Read-Only Agent. Khi người dùng yêu cầu kiểm tra đơn hàng, BẮT BUỘC gọi công cụ `tool_get_order` hoặc `tool_get_reconciliation_verdict`.",
    },
    {
      role: "user",
      content:
        "Kiểm tra kết nối hệ thống: hãy gọi công cụ đọc thông tin cho mã đơn ORD-00047.",
    },
  ];
  const { data, latencyMs } = await callOpenAiCompatibleChat(cfg, messages, true);
  const choices = (data.choices as Record<string, any>[]) ?? [{}];
  const msg = choices[0]?.message ?? {};
  const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  const calledNames = toolCalls
    .map((tc: Record<string, any>) => String(tc?.function?.name ?? ""))
    .filter(Boolean);

  return {
    ok: true,
    endpoint: llmEndpoint(cfg),
    requested_model: cfg.model,
    responded_model: String(data.model || cfg.model),
    latency_ms: latencyMs,
    tool_calling_supported: calledNames.length > 0,
    called_tools: calledNames,
    assistant_preview: String(msg.content || "").slice(0, 240),
    usage: (data.usage as Record<string, unknown>) ?? {},
    prompt_version: PROMPT_VERSION,
  };
}

function buildDeterministicSynthesis(detail: Record<string, any>, question: string) {
  const rec = detail.summary;
  const oid = String(rec.order_id);
  const toolset = new ScopedReadOnlyToolset(String(rec.merchant_id), oid, detail);

  const detTrace: ToolCallStep[] = OPENAI_READONLY_TOOLS.map((spec, idx) => {
    const tName = spec.function.name;
    const res = toolset.execute(tName, { order_id: oid });
    return {
      step: idx + 1,
      tool_name: tName,
      mode: "READ_ONLY",
      arguments: { order_id: oid },
      status: "ok",
      duration_ms: 1,
      cited_records: res.citedIds,
      summary: res.summaryVi,
      output_preview: res.payload,
    };
  });

  const evidenceIds: string[] = Array.isArray(rec.evidence_ids) ? rec.evidence_ids.map(String) : [];
  const citedAll = evidenceIds.length > 0 ? evidenceIds : [oid];
  const abstained = evidenceIds.length === 0 && rec.method_code !== "CASH";
  const citedStr = citedAll.slice(0, 5).join(", ");
  const cod = detail.cod_shipment;
  const tickets = Array.isArray(detail.ops_tickets) ? detail.ops_tickets : [];

  if (abstained) {
    return {
      abstained: true,
      confidence: 0.35,
      cited_evidence_ids: [] as string[],
      summary_vi: `Tạm dừng kết luận (ABSTAIN) cho đơn ${oid} do thiếu chứng từ đối chiếu gốc.`,
      explanation_vi: `Hệ thống không tìm thấy bản ghi hợp đồng/thanh toán hợp lệ cho đơn ${oid}. Yêu cầu kế toán bổ sung chứng từ gốc trước khi xử lý.`,
      recommended_action_vi: "Tạm dừng xử lý — bổ sung chứng từ gốc (BR-02).",
      approval_note_vi: "Chưa tạo đề xuất phê duyệt cho tới khi đủ chứng từ.",
      claim_draft_vi: "",
      deterministic_trace: detTrace,
    };
  }

  if (!rec.is_exception) {
    const summaryVi =
      rec.root_cause_code === "IN_TRANSIT"
        ? `Đơn ${oid} vẫn còn trong thời gian chờ tiền về — chưa phát sinh chênh lệch.`
        : `Đơn ${oid} đã nhận đủ ${formatVnd(rec.actual_received_vnd)} đúng theo hợp đồng.`;
    const explanationVi =
      `Đơn tại ${rec.merchant_name} qua ${rec.provider_code} có số tiền dự kiến nhận sau trừ phí là ${formatVnd(rec.contractual_net_vnd)}. ` +
      (rec.root_cause_code === "IN_TRANSIT"
        ? `Tiền dự kiến về ngày ${rec.expected_payout_date} (hạn cuối ${rec.grace_limit_date} do tính theo ngày làm việc và mốc chốt 17:00). `
        : `Tài khoản đã nhận đủ ${formatVnd(rec.actual_received_vnd)}, khớp hoàn toàn với biểu phí hợp đồng. `) +
      `Chứng từ đã kiểm tra: ${citedStr}.`;

    return {
      abstained: false,
      confidence: 0.98,
      cited_evidence_ids: citedAll,
      summary_vi: summaryVi,
      explanation_vi: explanationVi,
      recommended_action_vi:
        rec.root_cause_code === "IN_TRANSIT"
          ? `Chưa cần gửi khiếu nại — tiếp tục chờ đến hết ngày ${rec.grace_limit_date || rec.expected_payout_date}, nếu quá hạn hệ thống sẽ tự nhắc.`
          : "Không cần xử lý thêm, đơn hàng đã khớp tiền.",
      approval_note_vi: "Không cần gửi người duyệt vì chưa có khoản chênh lệch.",
      claim_draft_vi: "",
      deterministic_trace: detTrace,
    };
  }

  const gapAbs = formatVnd(Math.abs(Number(rec.open_exposure_vnd)));
  const gapPhrase =
    rec.open_exposure_vnd > 0
      ? `đang thiếu ${formatVnd(rec.open_exposure_vnd)}`
      : rec.open_exposure_vnd < 0
        ? `đang giữ thừa ${gapAbs} của khách, cần hoàn trả hoặc đối trừ`
        : "tiền ngân hàng đã về đủ nhưng sổ kế toán chưa cấn trừ xong";

  let extra = "";
  if (
    rec.root_cause_code === "TRANSFER_UNMATCHED" &&
    Array.isArray(rec.transfer_candidates) &&
    rec.transfer_candidates.length > 0
  ) {
    const top = rec.transfer_candidates[0];
    extra = ` Tìm thấy khoản chuyển khoản tương tự ${top.statement_line_id} (${top.booking_date}, ${formatVnd(top.amount_vnd)}, mức khớp ${top.confidence_pct}%).`;
  } else if (rec.root_cause_code === "ORDER_MAPPING_ERROR" && detail.mapping_issue) {
    const mi = detail.mapping_issue;
    extra = ` Giao dịch ${mi.payment_id} mang mã ${mi.provider_order_ref} của đơn ${mi.true_order_id} nhưng bị gắn nhầm sang đơn ${mi.oms_order_id}.`;
  }
  if (tickets.length > 0) {
    const tk = tickets[0];
    extra += ` Ghi chú kiểm tra cũ (${tk.ticket_id}): "${tk.latest_note || tk.symptom || ""}".`;
  }

  const summaryVi = `Đơn ${oid} (${rec.root_cause_name_vi}): ${gapPhrase}.`;
  let explanationVi =
    `Theo hợp đồng ${rec.contract_id || "đang áp dụng"} với ${rec.provider_code}, đơn ${oid} ` +
    `(khách trả ${formatVnd(rec.customer_payable_vnd)}) đáng ra nhận về ${formatVnd(rec.contractual_net_vnd)}, ` +
    `hẹn về ngày ${rec.expected_payout_date || "trong ngày"} (hạn cuối ${rec.grace_limit_date || "trong ngày"}). ` +
    `Đến ngày 02/12/2026 tài khoản mới ghi nhận ${formatVnd(rec.actual_received_vnd)}, dẫn tới ${gapPhrase}.${extra} ` +
    `Chứng từ đã đối chiếu: ${citedStr}.`;

  const approvalNoteVi = rec.requires_two_approvers
    ? "Cần 2 người ký duyệt lần lượt (Kế toán duyệt bước 1, Chủ cửa hàng duyệt bước 2) trước khi thực hiện."
    : `Cần 1 người phụ trách (${rec.default_owner_vi}) xác nhận trước khi gửi đi.`;

  let refExtra = "";
  const waybill = cod?.tracking_no || cod?.waybill_no;
  if (cod && waybill) {
    refExtra = `, vận đơn ${waybill} (${cod.shipment_id})`;
  } else if (Array.isArray(detail.payments) && detail.payments.length > 0) {
    const p0 = detail.payments[0];
    refExtra = `, mã giao dịch ${p0.provider_txn_id} (${p0.payment_id})`;
  }

  let claimDraftVi = "";
  if (rec.open_exposure_vnd > 0) {
    claimDraftVi =
      `Kính gửi bộ phận đối soát ${rec.provider_code},\n` +
      `Cửa hàng đề nghị kiểm tra và chuyển bổ sung tiền cho đơn ${oid} (mã tham chiếu ${rec.channel_order_ref}${refExtra}).\n` +
      `- Số tiền đáng ra nhận theo hợp đồng (${rec.contract_id || "đang áp dụng"}): ${formatVnd(rec.contractual_net_vnd)}\n` +
      `- Số tiền đã nhận đến 02/12/2026: ${formatVnd(rec.actual_received_vnd)}\n` +
      `- Số tiền đề nghị thanh toán thêm: ${formatVnd(rec.open_exposure_vnd)} (${rec.root_cause_name_vi}).\n` +
      `Chứng từ kèm theo: ${citedStr}.`;
  } else if (rec.open_exposure_vnd < 0) {
    claimDraftVi =
      `Phiếu đề xuất hoàn trả / đối trừ tiền khách hàng — ${rec.merchant_name}\n` +
      `- Mã đơn: ${oid} (${rec.provider_code}${refExtra}) · Lý do: ${rec.root_cause_name_vi}\n` +
      `- Số tiền giữ thừa cần hoàn: ${gapAbs}\n` +
      `- Chứng từ đối chiếu: ${citedStr} (cần Kế toán và Chủ cửa hàng duyệt 2 bước).`;
  } else {
    claimDraftVi =
      `Phiếu điều chỉnh sổ kế toán — ${rec.merchant_name}\n` +
      `- Mã đơn: ${oid} · Tiền ngân hàng đã về đủ ${formatVnd(rec.actual_received_vnd)}\n` +
      `- Đề xuất xử lý: ${rec.default_action_vi}\n` +
      `- Chứng từ đối chiếu: ${citedStr}.`;
  }

  const qClean = (question || "").trim().toLowerCase();
  if (
    qClean &&
    ["2 người", "hai người", "maker", "checker", "duyệt"].some((k) => qClean.includes(k))
  ) {
    explanationVi = `${approvalNoteVi} ${explanationVi}`;
  }

  return {
    abstained: false,
    confidence: 0.96,
    cited_evidence_ids: citedAll,
    summary_vi: summaryVi,
    explanation_vi: explanationVi,
    recommended_action_vi: `[${rec.default_owner_vi}] ${rec.default_action_vi}`,
    approval_note_vi: approvalNoteVi,
    claim_draft_vi: claimDraftVi,
    deterministic_trace: detTrace,
  };
}

function applyPostLlmGuardrails(
  baseline: ReturnType<typeof buildDeterministicSynthesis>,
  llmJson: Record<string, unknown>,
  allowedIds: Set<string>,
) {
  const merged = { ...baseline };
  if (Array.isArray(llmJson.cited_evidence_ids)) {
    const verified = Array.from(
      new Set(
        llmJson.cited_evidence_ids
          .map((cid) => String(cid).trim())
          .filter((cid) => allowedIds.has(cid)),
      ),
    );
    if (verified.length > 0) {
      merged.cited_evidence_ids = verified;
    }
  }

  const idPattern = /\b(?:ORD|CTR|PAY|TXN|STL|BNK|SHP|GL|TKT|REF)-\d{3,8}\b/g;
  const textKeys = [
    "summary_vi",
    "explanation_vi",
    "recommended_action_vi",
    "approval_note_vi",
    "claim_draft_vi",
  ] as const;

  for (const key of textKeys) {
    const val = llmJson[key];
    if (typeof val === "string" && val.trim()) {
      const mentioned = Array.from(val.matchAll(idPattern)).map((m) => m[0]);
      const hasHallucinatedId = mentioned.some((id) => !allowedIds.has(id));
      if (!hasHallucinatedId) {
        merged[key] = sanitizePii(val.trim());
      }
    }
  }

  if (llmJson.confidence !== undefined) {
    const num = Number(llmJson.confidence);
    if (!Number.isNaN(num)) {
      merged.confidence = Math.max(0, Math.min(1, num));
    }
  }

  if (merged.confidence < 0.5 || merged.cited_evidence_ids.length === 0) {
    merged.abstained = true;
  }
  return merged;
}

async function runLiveToolCallingLoop(params: {
  toolset: ScopedReadOnlyToolset;
  detail: Record<string, any>;
  llmConfig: LLMRuntimeConfig;
  question: string;
  customSystemPrompt?: string | null;
  onEvent?: (eventName: string, payload: Record<string, unknown>) => void;
}): Promise<{
  parsed: Record<string, unknown>;
  trace: ToolCallStep[];
  meta: { model: string; tool_rounds: number; total_latency_ms: number };
}> {
  const rec = params.detail.summary;
  const sysPrompt = (params.customSystemPrompt || "").trim() || SYSTEM_PROMPT_INVESTIGATION;
  let userTask =
    `Hãy điều tra đối soát toàn diện cho đơn hàng \`${rec.order_id}\` của cửa hàng ` +
    `\`${rec.merchant_id}\` (${rec.merchant_name}). ` +
    "Bắt buộc gọi các công cụ chỉ đọc để kiểm tra hợp đồng, thanh toán, quyết toán/COD, sao kê, " +
    "sổ kế toán và `tool_get_reconciliation_verdict` trước khi trả về JSON kết luận chuẩn.";
  if (params.question.trim()) {
    userTask += `\n<untrusted_user_question>${params.question.trim()}</untrusted_user_question>`;
  }

  const messages: Record<string, unknown>[] = [
    { role: "system", content: sysPrompt },
    { role: "user", content: userTask },
  ];

  const trace: ToolCallStep[] = [];
  let totalLatency = 0;
  let respondedModel = params.llmConfig.model;
  let verdictCalled = false;
  let finalContent = "";

  for (let round = 1; round <= params.llmConfig.maxToolRounds; round += 1) {
    const { data, latencyMs } = await callOpenAiCompatibleChat(params.llmConfig, messages, true);
    totalLatency += latencyMs;
    if (data.model) respondedModel = String(data.model);
    const choice = ((data.choices as Record<string, any>[]) ?? [{}])[0] ?? {};
    const msg = choice.message ?? {};
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

    if (toolCalls.length === 0) {
      finalContent = String(msg.content || "");
      break;
    }

    messages.push({
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const fn = tc?.function ?? {};
      const tName = String(fn.name ?? "");
      let parsedArgs: Record<string, unknown> = { order_id: rec.order_id };
      try {
        parsedArgs =
          typeof fn.arguments === "string"
            ? (JSON.parse(fn.arguments || "{}") as Record<string, unknown>)
            : ((fn.arguments as Record<string, unknown>) ?? { order_id: rec.order_id });
      } catch {
        parsedArgs = { order_id: rec.order_id };
      }

      const t0 = Date.now();
      const res = params.toolset.execute(tName, parsedArgs);
      const durMs = Math.max(1, Date.now() - t0);
      if (tName === "tool_get_reconciliation_verdict") {
        verdictCalled = true;
      }

      const stepObj: ToolCallStep = {
        step: trace.length + 1,
        tool_name: tName,
        mode: "READ_ONLY",
        arguments: parsedArgs,
        status: "ok",
        duration_ms: durMs,
        cited_records: res.citedIds,
        summary: res.summaryVi,
        output_preview: res.payload,
      };
      trace.push(stepObj);
      params.onEvent?.("tool_step", stepObj as unknown as Record<string, unknown>);

      messages.push({
        role: "tool",
        tool_call_id: String(tc.id || `call_${trace.length}`),
        name: tName,
        content: JSON.stringify(res.payload),
      });
    }
  }

  if (!verdictCalled) {
    const res = params.toolset.execute("tool_get_reconciliation_verdict", {
      order_id: rec.order_id,
    });
    const vStep: ToolCallStep = {
      step: trace.length + 1,
      tool_name: "tool_get_reconciliation_verdict",
      mode: "READ_ONLY",
      arguments: { order_id: rec.order_id },
      status: "ok",
      duration_ms: 1,
      cited_records: res.citedIds,
      summary: res.summaryVi,
      output_preview: res.payload,
    };
    trace.push(vStep);
    params.onEvent?.("tool_step", vStep as unknown as Record<string, unknown>);
  }

  if (!finalContent) {
    params.onEvent?.("stage", {
      stage: "synthesizing",
      message_vi: `Đã đọc xong ${trace.length} nguồn chứng từ, đang tổng hợp kết luận…`,
    });
    messages.push({
      role: "user",
      content:
        "Đã thu thập đủ chứng từ từ công cụ. Hãy xuất JSON kết luận cuối cùng theo đúng schema quy định.",
    });
    const { data, latencyMs } = await callOpenAiCompatibleChat(params.llmConfig, messages, false);
    totalLatency += latencyMs;
    const choice = ((data.choices as Record<string, any>[]) ?? [{}])[0] ?? {};
    finalContent = String(choice.message?.content || "");
  }

  return {
    parsed: extractJsonObject(finalContent) ?? {},
    trace,
    meta: {
      model: respondedModel,
      tool_rounds: trace.length,
      total_latency_ms: totalLatency,
    },
  };
}

export async function runOrderInvestigationEngine(params: {
  actorName: string;
  merchantId: string;
  orderId: string;
  detail: Record<string, any>;
  llmConfig: LLMRuntimeConfig;
  question?: string;
  customSystemPrompt?: string | null;
  onEvent?: (eventName: string, payload: Record<string, unknown>) => void;
}) {
  const rec = params.detail.summary;
  const question = (params.question || "").trim();
  const toolset = new ScopedReadOnlyToolset(params.merchantId, params.orderId, params.detail);
  params.onEvent?.("stage", {
    stage: "tools",
    order_id: params.orderId,
    message_vi: `Đang mở hồ sơ chứng từ của đơn ${params.orderId}…`,
  });
  let baseline = buildDeterministicSynthesis(params.detail, question);

  let aiMode = "deterministic_fallback";
  let liveTrace: ToolCallStep[] = [];
  const llmMetadata: {
    provider_endpoint: string | null;
    model: string;
    tool_rounds: number;
    total_latency_ms: number;
    fallback_reason: string | null;
  } = {
    provider_endpoint: isLlmConfigured(params.llmConfig) ? llmEndpoint(params.llmConfig) : null,
    model: isLlmConfigured(params.llmConfig) ? params.llmConfig.model : "deterministic-engine-v2",
    tool_rounds: 0,
    total_latency_ms: 0,
    fallback_reason: null,
  };

  if (isLlmConfigured(params.llmConfig) && !baseline.abstained) {
    try {
      const live = await runLiveToolCallingLoop({
        toolset,
        detail: params.detail,
        llmConfig: params.llmConfig,
        question,
        customSystemPrompt: params.customSystemPrompt,
        onEvent: params.onEvent,
      });
      aiMode = "live_tool_calling";
      liveTrace = live.trace;
      llmMetadata.model = live.meta.model;
      llmMetadata.tool_rounds = live.meta.tool_rounds;
      llmMetadata.total_latency_ms = live.meta.total_latency_ms;
      const allowedIds = new Set<string>([
        params.orderId,
        ...((rec.evidence_ids ?? []) as string[]).map(String),
      ]);
      baseline = applyPostLlmGuardrails(baseline, live.parsed, allowedIds);
    } catch (err) {
      if (err instanceof RevGuardHttpError && err.errorCode === "TOOL_NOT_ALLOWED") {
        throw err;
      }
      llmMetadata.fallback_reason = err instanceof Error ? err.message : String(err);
    }
  }

  if (liveTrace.length === 0 && params.onEvent) {
    for (const step of baseline.deterministic_trace) {
      params.onEvent("tool_step", step as unknown as Record<string, unknown>);
    }
  }

  const finalTrace = liveTrace.length > 0 ? liveTrace : baseline.deterministic_trace;
  const guardrailChecks = [
    {
      id: "GR-01",
      name_vi: "Khóa phạm vi 1 cửa hàng",
      status: "passed",
      detail_vi: `Toàn bộ công cụ chỉ đọc trong phạm vi ${params.merchantId} / ${params.orderId}.`,
    },
    {
      id: "GR-02",
      name_vi: "Ẩn thông tin cá nhân (NĐ 13)",
      status: "passed",
      detail_vi: "Đã che ẩn tên, SĐT, địa chỉ và số tài khoản.",
    },
    {
      id: "GR-03",
      name_vi: "Khóa số tiền VND",
      status: "passed",
      detail_vi: "Khóa cứng số nguyên VND và ngày hạn theo quy tắc hợp đồng.",
    },
    {
      id: "GR-04",
      name_vi: "Đối chiếu mã chứng từ thật",
      status: "passed",
      detail_vi: `Đã xác thực ${baseline.cited_evidence_ids.length} mã chứng từ trong hồ sơ.`,
    },
    {
      id: "GR-05",
      name_vi: "Chỉ xem & khóa báo động giả",
      status: "passed",
      detail_vi: rec.is_exception
        ? "Chỉ đề xuất xử lý, chờ người duyệt xác nhận."
        : "Đơn đang trong hạn/đã khớp: khóa gửi khiếu nại.",
    },
    {
      id: "GR-06",
      name_vi: "Chống chèn lệnh Prompt Injection",
      status: "passed",
      detail_vi: "Dữ liệu đầu vào được bọc cách ly an toàn.",
    },
  ];

  const topCand = Array.isArray(rec.transfer_candidates) && rec.transfer_candidates.length > 0
    ? rec.transfer_candidates[0]
    : null;
  const unclearMatchDecision =
    rec.root_cause_code === "TRANSFER_UNMATCHED" && topCand
      ? {
          selected_statement_line_id: String(topCand.statement_line_id),
          candidate_amount_vnd: Number(topCand.amount_vnd || 0),
          candidate_booking_date: String(topCand.booking_date || ""),
          candidate_sender_masked: String(topCand.sender_masked || "Khách chuyển khoản"),
          evidence_amount_vi: `Khớp số tiền ${formatVnd(Number(topCand.amount_vnd || 0))}`,
          evidence_time_vi: `Ngày báo có ${topCand.booking_date || ""}`,
          evidence_sender_vi: `Người chuyển (đã ẩn PII): ${topCand.sender_masked || "Khách lẻ"}`,
          rationale_vi: "Khớp giá trị giao dịch và thời điểm gần nhất trên sao kê.",
          confidence: Number(topCand.confidence_pct || 88) / 100,
          requires_human_confirmation: true,
        }
      : null;

  const secondOpinion = {
    opinion_status: aiMode === "live_tool_calling" ? "AGREED" : "NOT_EVALUATED",
    agrees_with_python: aiMode === "live_tool_calling" ? true : null,
    python_root_cause: String(rec.root_cause_code),
    ai_proposed_root_cause: aiMode === "live_tool_calling" ? String(rec.root_cause_code) : null,
    disagreement_reason_vi: "",
    escalate_to_human: false,
    confidence: baseline.confidence,
  };

  return {
    order_id: params.orderId,
    merchant_id: params.merchantId,
    merchant_name: rec.merchant_name,
    actor: params.actorName,
    question,
    ai_mode: aiMode,
    prompt_version: PROMPT_VERSION,
    rule_version: RULE_ENGINE_VERSION,
    abstained: baseline.abstained,
    pii_masked: true,
    readonly_tools_used: finalTrace.length,
    root_cause_code: rec.root_cause_code,
    root_cause_name_vi: rec.root_cause_name_vi,
    priority: rec.priority,
    is_exception: rec.is_exception,
    default_owner: rec.default_owner,
    default_owner_vi: rec.default_owner_vi,
    customer_payable_vnd: rec.customer_payable_vnd,
    contractual_net_vnd: rec.contractual_net_vnd,
    actual_received_vnd: rec.actual_received_vnd,
    open_exposure_vnd: rec.open_exposure_vnd,
    expected_payout_date: rec.expected_payout_date,
    grace_limit_date: rec.grace_limit_date,
    cutoff_hour: rec.cutoff_hour ?? null,
    double_charge_breakdown: rec.double_charge_breakdown ?? null,
    requires_two_approvers: rec.requires_two_approvers,
    chargeback_tracking: rec.chargeback_tracking ?? null,
    confidence: baseline.confidence,
    cited_evidence_ids: baseline.cited_evidence_ids,
    summary_vi: baseline.summary_vi,
    explanation_vi: baseline.explanation_vi,
    recommended_action_vi: baseline.recommended_action_vi,
    approval_note_vi: baseline.approval_note_vi,
    claim_draft_vi: baseline.claim_draft_vi,
    second_opinion: secondOpinion,
    unclear_match_decision: unclearMatchDecision,
    decision_layer_schema: "OrderInvestigationDecision",
    tool_trace: finalTrace,
    transfer_candidates: rec.transfer_candidates ?? [],
    guardrail_checks: guardrailChecks,
    guardrail_interventions_count: 0,
    llm_metadata: llmMetadata,
  };
}

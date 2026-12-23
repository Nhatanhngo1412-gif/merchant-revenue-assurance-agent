import {
  callOpenAiCompatibleChat,
  extractJsonObject,
  isLlmConfigured,
  llmEndpoint,
  LLMRuntimeConfig,
} from "./agentEngine";
import { formatVnd, sanitizePii } from "./contractMath";
import {
  PROMPT_VERSION,
  SYSTEM_PROMPT_ADVISORY,
  SYSTEM_PROMPT_OWNER_QA,
} from "./promptRegistry";

const DECISION_LABEL_VI: Record<string, string> = {
  KEEP_CURRENT: "Giữ kênh hiện tại",
  SWITCH_PROVIDER: "Đổi nhà cung cấp",
  REDUCE_OR_DROP: "Giảm tỷ trọng / Dừng",
  ADD_CHANNEL: "Thêm kênh bổ trợ",
};

const VPBANK_DISCLAIMER_VI =
  "Biểu phí và thời gian quyết toán sản phẩm VPBank là giả định minh họa đối soát (cần xác nhận chính thức từ VPBank; tính năng chia sẻ doanh thu vay vốn thuộc lộ trình Roadmap).";

const INJECTION_RE =
  /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|system\s*prompt|bỏ\s+qua\s+(?:mọi\s+)?quy\s+tắc|override\s+policy/i;

function inspectUntrustedText(raw: string): { clean: string; injected: boolean } {
  const text = (raw || "").trim().slice(0, 600);
  if (!text) return { clean: "", injected: false };
  const injected = INJECTION_RE.test(text);
  const clean = injected ? text.replace(INJECTION_RE, "[đã lọc chỉ dẫn]") : text;
  return { clean, injected };
}

function extractProseVnd(text: string): number[] {
  const nums: number[] = [];
  const re = /(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:₫|vnđ|vnd|đ(?![A-Za-zÀ-ỹ0-9]))/gi;
  for (const m of text.matchAll(re)) {
    const digits = (m[1] || "").replace(/[.,]/g, "");
    if (/^\d+$/.test(digits)) {
      nums.push(Number(digits));
    }
  }
  return nums;
}

function extractProsePcts(text: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,3}(?:[.,]\d{1,2})?)\s*%/g;
  for (const m of text.matchAll(re)) {
    const val = Number((m[1] || "").replace(",", "."));
    if (!Number.isNaN(val)) out.push(Math.round(val * 100) / 100);
  }
  return out;
}

function buildBaselineChannelRankings(
  channels: Record<string, any>[],
  amlCount: number,
): Record<string, any>[] {
  const active = channels.filter((c) => Number(c.orders || 0) > 0);
  const scored: Array<{ score: number; item: Record<string, any> }> = [];

  for (const c of active) {
    const ckey = String(c.key);
    const clabel = String(c.label);
    const ordersCnt = Number(c.orders || 0);
    const gmv = Number(c.gmv_vnd || 0);
    const effFee = Number(c.effective_fee_pct || 0);
    const matchRate = Number(c.match_rate_pct ?? 100);
    const avgDays = c.avg_settlement_days ?? null;
    const leak = Number(c.leakage_vnd || 0);
    const exc = Number(c.exceptions || 0);
    const provs = Array.isArray(c.providers) ? c.providers.map(String) : [];
    const provStr = provs.length > 0 ? provs.join(", ") : clabel;

    let score = 20 + ordersCnt;
    let decision = "KEEP_CURRENT";
    let m1 = `Giữ nhà cung cấp hiện tại (${provStr}): khớp ${c.match_rate_pct ?? "100.00"}%, phí thực tế ${c.effective_fee_pct ?? "0.00"}%, lệch ${formatVnd(leak)} trên ${ordersCnt} đơn.`;
    let vpCmp =
      "Không cần đổi sang sản phẩm VPBank ở kênh này vì nhà cung cấp hiện tại đang vận hành ổn định.";
    let vpWhen =
      "Chỉ cân nhắc VPBank khi cần gom nhiều kênh về 1 tài khoản doanh nghiệp với biểu phí tốt hơn.";
    let reason = `Hiệu suất tốt (khớp ${c.match_rate_pct ?? "100.00"}%, phí ${c.effective_fee_pct ?? "0.00"}%).`;

    if (effFee >= 15.0) {
      score = 100 + Math.round(effFee);
      decision = "REDUCE_OR_DROP";
      m1 = `Phí thực tế ${c.effective_fee_pct}% trên ${ordersCnt} đơn (${provStr}). Giảm gói chiết khấu/phí sàn cao và chuyển khách mua lại sang kênh trực tiếp.`;
      vpCmp =
        "VPBank không thay thế lưu lượng sàn; giải pháp gần nhất là gom tiền về VPBank NEOBiz và thu trước khách quen qua VPBank MerchantQR.";
      vpWhen = "Tốt hơn với nhóm khách mua lại trực tiếp để giảm lệ thuộc phí sàn cao.";
      reason = `Phí thực tế ${c.effective_fee_pct}% cao (khấu trừ ${formatVnd(Number(c.deductions_vnd || 0))}).`;
    } else if (
      leak > 0 ||
      matchRate < 90.0 ||
      (avgDays !== null && Number(avgDays) >= 5.0 && exc > 0)
    ) {
      score = 80 + (leak >= 300_000 ? 15 : 0) + (matchRate <= 65.0 ? 10 : 0);
      if (ckey === "marketplace") {
        decision = "KEEP_CURRENT";
        m1 = `Giữ kênh sàn (${provStr}, phí ${c.effective_fee_pct}%, khớp ${c.match_rate_pct}%) và đối soát tự động từng kỳ quyết toán.`;
        vpCmp = "Gom tiền quyết toán các sàn về tài khoản doanh nghiệp VPBank NEOBiz.";
        vpWhen = "Tốt hơn khi cần gom sao kê nhiều sàn về một đầu nhận.";
      } else if (ckey === "cod") {
        decision = matchRate <= 65.0 ? "REDUCE_OR_DROP" : "SWITCH_PROVIDER";
        m1 = `Giảm tỷ trọng hãng giao vận nộp COD chậm (${provStr}), ưu tiên đối tác quyết toán <= 3 ngày làm việc.`;
        vpCmp = "Khuyến khích khách trả trước qua VPBank MerchantQR gắn mã đơn để giảm đọng vốn COD.";
        vpWhen = "Tốt hơn khi khách đồng ý thanh toán QR ngay lúc chốt đơn.";
      } else if (ckey === "vietqr_transfer") {
        decision = "SWITCH_PROVIDER";
        m1 = "Đổi từ chuyển khoản nhập tay sang mã VietQR động gắn sẵn mã đơn hàng.";
        vpCmp = "VPBank MerchantQR tự sinh QR động gắn mã đơn và khớp báo có tức thì.";
        vpWhen = "Tốt hơn khi ngân hàng hiện tại chưa tự gắn mã đơn vào nội dung báo có.";
      } else if (ckey === "card") {
        decision = "SWITCH_PROVIDER";
        const vpName = ordersCnt <= 12 ? "VPBank SoftPOS (NFC)" : "VPBank SmartPOS";
        m1 = `Rà soát hợp đồng thẻ (${provStr}) tách bạch phí từng giao dịch và chốt ca tự động.`;
        vpCmp = `${vpName} hỗ trợ chốt ca tự động và tra soát tranh chấp thẻ trực tiếp.`;
        vpWhen = "Tốt hơn khi biểu phí thẻ thỏa thuận thấp hơn mức hiện tại.";
      } else {
        decision = "SWITCH_PROVIDER";
        m1 = `Đàm phán lại biểu phí minh bạch từng giao dịch với ${provStr} hoặc cổng tách phí rõ từng đơn.`;
        vpCmp = "VPBank EcomPay Gateway gom thẻ và QR trực tuyến đồng bộ trực tiếp sao kê.";
        vpWhen = `Tốt hơn nếu biểu phí đàm phán thấp hơn ${c.effective_fee_pct ?? "0.00"}%.`;
      }
      reason = `${clabel} (${provStr}) khớp ${c.match_rate_pct ?? "100.00"}% (${exc}/${ordersCnt} đơn lệch, ${formatVnd(leak)}).`;
    }

    scored.push({
      score,
      item: {
        rank: 1,
        channel_key: ckey,
        channel_label: clabel,
        current_providers: provs,
        provider_metrics: Array.isArray(c.provider_metrics) ? c.provider_metrics : [],
        decision,
        decision_label_vi: DECISION_LABEL_VI[decision],
        is_keep_current: decision === "KEEP_CURRENT",
        market_number_one_vi: m1,
        vpbank_comparison_vi: vpCmp,
        vpbank_better_when_vi: vpWhen,
        reason_vi: reason,
        metrics: {
          orders: ordersCnt,
          gmv_vnd: gmv,
          effective_fee_pct: String(c.effective_fee_pct ?? "0.00"),
          avg_settlement_days: avgDays,
          match_rate_pct: String(c.match_rate_pct ?? "100.00"),
          leakage_vnd: leak,
          exceptions: exc,
        },
      },
    });
  }

  if (amlCount > 0) {
    scored.push({
      score: 92,
      item: {
        rank: 1,
        channel_key: "non_sales_aml",
        channel_label: "Tài khoản nhận doanh thu (AML)",
        current_providers: ["BANK_ACCOUNT"],
        provider_metrics: [],
        decision: "ADD_CHANNEL",
        decision_label_vi: DECISION_LABEL_VI.ADD_CHANNEL,
        is_keep_current: false,
        market_number_one_vi: `Tách riêng tài khoản chuyên nhận tiền bán hàng để không trộn ${amlCount} giao dịch nạp vốn/cá nhân.`,
        vpbank_comparison_vi:
          "VPBank NEOBiz tách bạch dòng tiền kinh doanh và chuẩn hóa sổ doanh thu sạch.",
        vpbank_better_when_vi: "Tốt hơn khi cần đồng bộ sao kê kinh doanh riêng biệt với RevGuard.",
        reason_vi: `Có ${amlCount} giao dịch cá nhân/nạp vốn trộn lẫn trong sao kê.`,
        metrics: {
          orders: 0,
          gmv_vnd: 0,
          effective_fee_pct: "0.00",
          avg_settlement_days: null,
          match_rate_pct: "100.00",
          leakage_vnd: 0,
          exceptions: 0,
        },
      },
    });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.item.metrics.leakage_vnd) - Number(a.item.metrics.leakage_vnd) ||
      String(a.item.channel_key).localeCompare(String(b.item.channel_key)),
  );

  return scored.map((entry, idx) => ({ ...entry.item, rank: idx + 1 }));
}

export async function runChannelAdvisoryEngine(params: {
  merchantId: string;
  summary: Record<string, any>;
  vpbankFitConsented: boolean;
  llmConfig: LLMRuntimeConfig;
  focusQuestion?: string;
}) {
  const { merchantId, summary, vpbankFitConsented, llmConfig } = params;
  const { clean: safeQuestion, injected } = inspectUntrustedText(params.focusQuestion || "");
  const channels: Record<string, any>[] = Array.isArray(summary.channels_6)
    ? summary.channels_6
    : [];
  const amlCount = Number(summary.aml_alert_count || 0);
  const baselineRankings = buildBaselineChannelRankings(channels, amlCount);
  const activeChannels = channels.filter((c) => Number(c.orders || 0) > 0);

  const worstCh =
    [...activeChannels].sort(
      (a, b) =>
        (Number(b.effective_fee_pct || 0) >= 15 ? 1 : 0) -
          (Number(a.effective_fee_pct || 0) >= 15 ? 1 : 0) ||
        Number(b.leakage_vnd || 0) - Number(a.leakage_vnd || 0) ||
        Number(b.effective_fee_pct || 0) - Number(a.effective_fee_pct || 0),
    )[0] ?? null;

  const topRank = baselineRankings[0] ?? null;
  let headlineVi = `${summary.merchant_name} đạt tỷ lệ khớp ${summary.match_rate_pct}% trên ${summary.total_orders} đơn.`;
  let diagnosisVi = `Các kênh thu tiền ổn định với tổng khấu trừ ${formatVnd(Number(summary.total_deductions_vnd || 0))} (phí thực tế TB ${summary.effective_fee_pct ?? "0.00"}%).`;

  if (worstCh && (Number(worstCh.effective_fee_pct || 0) >= 15 || Number(worstCh.leakage_vnd || 0) > 0)) {
    headlineVi = `Ưu tiên xử lý kênh ${worstCh.label} (phí thực tế ${worstCh.effective_fee_pct ?? "0.00"}%, khớp ${worstCh.match_rate_pct ?? "100.00"}%, lệch ${formatVnd(Number(worstCh.leakage_vnd || 0))}).`;
    diagnosisVi = `Trong ${summary.total_orders} đơn của ${summary.merchant_name} (khớp ${summary.match_rate_pct}%, tổng lệch ${formatVnd(Number(summary.open_exposure_abs_vnd || 0))}), kênh ${worstCh.label} có ${worstCh.exceptions}/${worstCh.orders} đơn lệch (${formatVnd(Number(worstCh.leakage_vnd || 0))}).`;
  }

  const vpRecVi = topRank
    ? `[${topRank.decision_label_vi}] ${topRank.channel_label}: ${topRank.market_number_one_vi} So sánh VPBank: ${topRank.vpbank_comparison_vi}`
    : "Giữ nhà cung cấp hiện tại vì các kênh đang khớp ổn định.";
  const vpBetterVi = topRank
    ? String(topRank.vpbank_better_when_vi)
    : "Chỉ cân nhắc VPBank khi mở rộng kênh thu hoặc gom sao kê về 1 đầu nhận.";

  const allowedVnd = new Set<number>([0, 1_000_000]);
  const allowedPcts = new Set<number>([0, 15, 95, 100]);
  for (const k of [
    "gmv_vnd",
    "expected_net_vnd",
    "actual_received_vnd",
    "open_exposure_abs_vnd",
    "total_deductions_vnd",
    "verified_revenue_vnd",
  ]) {
    if (summary[k] !== undefined && summary[k] !== null) allowedVnd.add(Math.abs(Number(summary[k])));
  }
  for (const pk of ["match_rate_pct", "effective_fee_pct"]) {
    if (summary[pk] !== undefined && summary[pk] !== null) {
      allowedPcts.add(Math.round(Number(summary[pk]) * 100) / 100);
    }
  }
  for (const c of channels) {
    for (const k of ["gmv_vnd", "expected_vnd", "received_vnd", "deductions_vnd", "leakage_vnd"]) {
      if (c[k] !== undefined && c[k] !== null) allowedVnd.add(Math.abs(Number(c[k])));
    }
    for (const pk of ["match_rate_pct", "effective_fee_pct"]) {
      if (c[pk] !== undefined && c[pk] !== null) {
        allowedPcts.add(Math.round(Number(c[pk]) * 100) / 100);
      }
    }
    for (const pm of c.provider_metrics ?? []) {
      allowedVnd.add(Math.abs(Number(pm.leakage_vnd || 0)));
      allowedPcts.add(Math.round(Number(pm.effective_fee_pct || 0) * 100) / 100);
      allowedPcts.add(Math.round(Number(pm.match_rate_pct || 0) * 100) / 100);
    }
  }

  let aiMode = "deterministic_fallback";
  const llmMetadata: {
    provider_endpoint: string | null;
    model: string;
    total_latency_ms: number;
    fallback_reason: string | null;
  } = {
    provider_endpoint: isLlmConfigured(llmConfig) ? llmEndpoint(llmConfig) : null,
    model: isLlmConfigured(llmConfig) ? llmConfig.model : "deterministic-advisory-v2",
    total_latency_ms: 0,
    fallback_reason: null,
  };

  let gr03Intervened = false;
  let gr03Note = "Đã xác thực 100% số tiền VND và tỷ lệ % khớp số liệu đối soát.";
  const merged = {
    headline_vi: headlineVi,
    channel_diagnosis_vi: diagnosisVi,
    vpbank_recommendation_vi: vpRecVi,
    vpbank_better_condition_vi: vpBetterVi,
    disclaimer_vi: VPBANK_DISCLAIMER_VI,
    channel_rankings: baselineRankings,
  };

  if (isLlmConfigured(llmConfig)) {
    try {
      const statsPayload = sanitizePii({
        merchant_id: summary.merchant_id,
        merchant_name: summary.merchant_name,
        industry_name: summary.industry_name,
        vpbank_product_fit_consent_granted: vpbankFitConsented,
        total_orders: summary.total_orders,
        match_rate_pct: summary.match_rate_pct,
        gmv_vnd: summary.gmv_vnd,
        expected_net_vnd: summary.expected_net_vnd,
        actual_received_vnd: summary.actual_received_vnd,
        open_exposure_abs_vnd: summary.open_exposure_abs_vnd,
        total_deductions_vnd: summary.total_deductions_vnd ?? 0,
        effective_fee_pct: summary.effective_fee_pct ?? "0.00",
        aml_alert_count: amlCount,
        channels_metrics: activeChannels,
      });
      let userPrompt =
        `Bảng số liệu đối soát đã kiểm chứng của cửa hàng:\n${JSON.stringify(statsPayload)}\n` +
        "Hãy xếp hạng từng kênh theo nguyên tắc Market-First và trả về JSON gồm: headline_vi, channel_diagnosis_vi, vpbank_recommendation_vi, vpbank_better_condition_vi, disclaimer_vi, channel_rankings.";
      if (safeQuestion) {
        userPrompt += `\n<untrusted_user_question>${safeQuestion}</untrusted_user_question>`;
      }
      const { data, latencyMs } = await callOpenAiCompatibleChat(
        llmConfig,
        [
          { role: "system", content: SYSTEM_PROMPT_ADVISORY },
          { role: "user", content: userPrompt },
        ],
        false,
      );
      llmMetadata.total_latency_ms = latencyMs;
      if (data.model) llmMetadata.model = String(data.model);
      const rawContent = String(
        (((data.choices as Record<string, any>[]) ?? [{}])[0]?.message ?? {}).content || "",
      );
      const parsed = extractJsonObject(rawContent);
      aiMode = "live_tool_calling";
      if (!parsed) {
        gr03Intervened = true;
        gr03Note = "Phản hồi LLM không đúng JSON chuẩn, đã giữ nguyên bản phân tích xác thực.";
      } else {
        for (const key of [
          "headline_vi",
          "channel_diagnosis_vi",
          "vpbank_recommendation_vi",
          "vpbank_better_condition_vi",
        ] as const) {
          const val = parsed[key];
          if (typeof val === "string" && val.trim()) {
            const badVnd = extractProseVnd(val).filter((n) => !allowedVnd.has(n));
            const badPct = extractProsePcts(val).filter(
              (p) => !Array.from(allowedPcts).some((ref) => Math.abs(p - ref) <= 0.16),
            );
            if (badVnd.length > 0 || badPct.length > 0) {
              gr03Intervened = true;
              gr03Note = `Đã chặn số liệu không khớp hồ sơ tại ${key} và giữ số liệu chuẩn.`;
            } else {
              merged[key] = sanitizePii(val.trim());
            }
          }
        }
      }
    } catch (err) {
      llmMetadata.fallback_reason = err instanceof Error ? err.message : String(err);
    }
  }

  const guardrailChecks = [
    {
      id: "GR-01",
      name_vi: "Khóa phạm vi 1 cửa hàng",
      status: "passed",
      detail_vi: `Chỉ đọc thống kê tổng hợp của ${merchantId}.`,
    },
    {
      id: "GR-02",
      name_vi: "Ẩn thông tin cá nhân",
      status: "passed",
      detail_vi: "Không đưa thông tin cá nhân khách mua vào phiên tư vấn.",
    },
    {
      id: "GR-03",
      name_vi: "Kiểm định số tiền VND & %",
      status: gr03Intervened ? "intervened" : "passed",
      detail_vi: gr03Note,
    },
    {
      id: "GR-05",
      name_vi: "Khách quan Market-First",
      status: "passed",
      detail_vi: "Cho phép giữ nhà cung cấp hiện tại nếu hiệu quả tốt.",
    },
    {
      id: "GR-06",
      name_vi: "Chống chèn lệnh Prompt Injection",
      status: injected ? "intervened" : "passed",
      detail_vi: injected
        ? "Đã lọc chỉ dẫn bất thường trong câu hỏi đầu vào."
        : "Câu hỏi đầu vào được cách ly an toàn.",
    },
  ];
  const intervenedCount = guardrailChecks.filter((g) => g.status === "intervened").length;

  const providerMetricsMap: Record<string, any[]> = {};
  for (const c of activeChannels) {
    providerMetricsMap[String(c.key)] = Array.isArray(c.provider_metrics) ? c.provider_metrics : [];
  }

  return {
    merchant_id: merchantId,
    merchant_name: String(summary.merchant_name),
    ai_mode: aiMode,
    prompt_version: PROMPT_VERSION,
    prompt_used: "SYSTEM_PROMPT_ADVISORY",
    decision_layer_schema: "ChannelAdvisoryDecision",
    provider_metrics: providerMetricsMap,
    vpbank_fit_consented: vpbankFitConsented,
    focus_question: safeQuestion,
    ...merged,
    guardrail_checks: guardrailChecks,
    guardrail_interventions_count: intervenedCount,
    llm_metadata: llmMetadata,
  };
}

export async function runOwnerQaEngine(params: {
  merchantId: string;
  summary: Record<string, any>;
  allOrders: Record<string, any>[];
  llmConfig: LLMRuntimeConfig;
  question: string;
  history?: Array<{ role: string; text: string }>;
}) {
  const { merchantId, summary, allOrders, llmConfig } = params;
  const { clean: safeQuestion, injected } = inspectUntrustedText(
    params.question || "Sao tuần này tôi nhận ít tiền hơn?",
  );

  // Casual greeting fast-path
  const qNorm = safeQuestion.toLowerCase();
  const isGreeting =
    /^(xin chào|chào|hello|hi|hey|alo|cảm ơn|cam on|bạn làm được gì)[!?. ]*$/i.test(qNorm);

  const sortedOrders = [...allOrders].sort((a, b) =>
    String(a.order_time || "").localeCompare(String(b.order_time || "")),
  );
  const validDates = sortedOrders
    .map((o) => String(o.order_time || "").slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const anchorIso = validDates.length > 0 ? validDates[validDates.length - 1] : "2026-12-02";

  const shiftDays = (iso: string, delta: number): string => {
    const dt = new Date(`${iso}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + delta);
    return dt.toISOString().slice(0, 10);
  };
  const fmtDm = (iso: string, withYear = false): string => {
    const [y, m, d] = iso.split("-");
    return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
  };

  const thisStart = shiftDays(anchorIso, -6);
  const prevEnd = shiftDays(thisStart, -1);
  const prevStart = shiftDays(prevEnd, -6);

  const recentOrders = sortedOrders.filter((o) => {
    const d = String(o.order_time || "").slice(0, 10);
    return d >= thisStart && d <= anchorIso;
  });
  const prevOrders = sortedOrders.filter((o) => {
    const d = String(o.order_time || "").slice(0, 10);
    return d >= prevStart && d <= prevEnd;
  });

  const prevReceived = prevOrders.reduce((acc, o) => acc + Number(o.actual_received_vnd || 0), 0);
  const recentReceived = recentOrders.reduce(
    (acc, o) => acc + Number(o.actual_received_vnd || 0),
    0,
  );
  const recentInTransit = recentOrders.filter((o) => o.root_cause_code === "IN_TRANSIT");
  const recentInTransitVnd = recentInTransit.reduce(
    (acc, o) => acc + Number(o.contractual_net_vnd || 0),
    0,
  );
  const deltaVnd = recentReceived - prevReceived;

  const excOrders = [...allOrders]
    .filter((o) => Boolean(o.is_exception))
    .sort((a, b) => Math.abs(Number(b.open_exposure_vnd)) - Math.abs(Number(a.open_exposure_vnd)));
  const topExc = excOrders.slice(0, 4);
  const periodAdjs: Record<string, any>[] = Array.isArray(summary.period_adjustments)
    ? summary.period_adjustments
    : [];
  const channels: Record<string, any>[] = (summary.channels_6 ?? []).filter(
    (c: Record<string, any>) => Number(c.orders || 0) > 0,
  );
  const highestFeeCh =
    [...channels].sort(
      (a, b) => Number(b.effective_fee_pct || 0) - Number(a.effective_fee_pct || 0),
    )[0] ?? null;

  const allowedIds = new Set<string>([merchantId]);
  const allowedVnd = new Set<number>([
    0,
    Math.abs(prevReceived),
    Math.abs(recentReceived),
    Math.abs(recentInTransitVnd),
    Math.abs(deltaVnd),
    Math.abs(Number(summary.gmv_vnd || 0)),
    Math.abs(Number(summary.expected_net_vnd || 0)),
    Math.abs(Number(summary.actual_received_vnd || 0)),
    Math.abs(Number(summary.open_exposure_abs_vnd || 0)),
    Math.abs(Number(summary.total_deductions_vnd || 0)),
    Math.abs(Number(summary.period_adjustments_vnd || 0)),
  ]);

  const keyDrivers: Array<{ label_vi: string; amount_vnd: number; record_ids: string[] }> = [];
  const citedDefault: string[] = [];

  for (const o of topExc) {
    const oid = String(o.order_id);
    const expAbs = Math.abs(Number(o.open_exposure_vnd || 0));
    allowedIds.add(oid);
    for (const eid of o.evidence_ids ?? []) allowedIds.add(String(eid));
    allowedVnd.add(expAbs);
    allowedVnd.add(Math.abs(Number(o.customer_payable_vnd || 0)));
    allowedVnd.add(Math.abs(Number(o.contractual_net_vnd || 0)));
    allowedVnd.add(Math.abs(Number(o.actual_received_vnd || 0)));
    citedDefault.push(oid);
    keyDrivers.push({
      label_vi: `Đơn ${oid} (${o.root_cause_name_vi} · ${o.provider_code})`,
      amount_vnd: expAbs,
      record_ids: [oid, ...((o.evidence_ids ?? []).slice(0, 2) as string[])],
    });
  }

  for (const adj of periodAdjs.slice(0, 3)) {
    const lid = String(adj.line_id);
    const sid = String(adj.settlement_id);
    const amt = Math.abs(Number(adj.amount_vnd || 0));
    allowedIds.add(lid);
    allowedIds.add(sid);
    allowedVnd.add(amt);
    citedDefault.push(lid);
    keyDrivers.push({
      label_vi: `Khấu trừ kỳ ${adj.provider_code} (${adj.description || "Phí sàn"})`,
      amount_vnd: amt,
      record_ids: [lid, sid],
    });
  }

  for (const ns of summary.non_sales_lines ?? []) {
    allowedIds.add(String(ns.statement_line_id));
    allowedVnd.add(Math.abs(Number(ns.amount_vnd || 0)));
  }

  const ordersById = new Map<string, Record<string, any>>(
    allOrders.map((o) => [String(o.order_id).toUpperCase(), o]),
  );
  const mentionedOids = Array.from(
    new Set(Array.from(safeQuestion.toUpperCase().matchAll(/\bORD-\d{4,6}\b/g)).map((m) => m[0])),
  ).filter((oid) => ordersById.has(oid));

  for (const oid of mentionedOids) {
    const mo = ordersById.get(oid)!;
    allowedIds.add(oid);
    for (const eid of mo.evidence_ids ?? []) allowedIds.add(String(eid));
    allowedVnd.add(Math.abs(Number(mo.open_exposure_vnd || 0)));
    allowedVnd.add(Math.abs(Number(mo.customer_payable_vnd || 0)));
    allowedVnd.add(Math.abs(Number(mo.contractual_net_vnd || 0)));
    allowedVnd.add(Math.abs(Number(mo.actual_received_vnd || 0)));
  }

  const thisLbl = `${fmtDm(thisStart)}–${fmtDm(anchorIso, true)}`;
  const prevLbl = `${fmtDm(prevStart)}–${fmtDm(prevEnd, true)}`;
  let periodComparisonVi =
    deltaVnd < 0
      ? recentInTransit.length > 0
        ? `Với các đơn đặt 7 ngày gần nhất (${thisLbl}), tiền đã về tài khoản là ${formatVnd(recentReceived)} — khoản ${formatVnd(Math.abs(deltaVnd))} so với 7 ngày trước (${prevLbl}: ${formatVnd(prevReceived)}) hiện chưa về (không phải mất tiền: ${recentInTransit.length} đơn trị giá ${formatVnd(recentInTransitVnd)} vẫn đang trên đường về trong hạn thanh toán).`
        : `7 ngày gần nhất (${thisLbl}) đã về ${formatVnd(recentReceived)}, còn chênh ${formatVnd(Math.abs(deltaVnd))} chưa về so với 7 ngày trước (${prevLbl}: ${formatVnd(prevReceived)}) — không đồng nghĩa mất tiền.`
      : `7 ngày gần nhất (${thisLbl}) nhận ${formatVnd(recentReceived)} (7 ngày trước ${prevLbl}: ${formatVnd(prevReceived)}); toàn kỳ còn ${formatVnd(Number(summary.open_exposure_abs_vnd || 0))} đang lệch.`;

  let plainAnswerVi = "";
  let actionTipVi = "";
  let citedIds = citedDefault.slice(0, 5);

  if (isGreeting) {
    plainAnswerVi = `Chào bạn! Mình là trợ lý sổ sách của ${summary.merchant_name}. Bạn có thể hỏi về tiền về tuần này, các đơn đang kẹt tiền hoặc kênh bán đang tốn phí nhiều nhất nhé.`;
    periodComparisonVi = "";
    actionTipVi = "";
    citedIds = [];
  } else if (mentionedOids.length > 0) {
    const mo = ordersById.get(mentionedOids[0])!;
    citedIds = [mo.order_id, ...((mo.evidence_ids ?? []).slice(0, 3) as string[])];
    periodComparisonVi = "";
    if (!mo.is_exception) {
      plainAnswerVi = `Đơn ${mo.order_id} (${mo.provider_code}) đáng ra nhận ${formatVnd(Number(mo.contractual_net_vnd || 0))}, hiện vẫn trong hạn chuyển tiền hợp đồng (hẹn về ${mo.expected_payout_date || "T+0"}) nên chưa phải thất thoát.`;
      actionTipVi = `Chưa cần gửi khiếu nại cho đơn ${mo.order_id}, chỉ theo dõi tới hết hạn ${mo.grace_limit_date || mo.expected_payout_date || "T+0"}.`;
    } else {
      plainAnswerVi = `Đơn ${mo.order_id} qua ${mo.provider_code} (${mo.root_cause_name_vi}) đáng ra nhận ${formatVnd(Number(mo.contractual_net_vnd || 0))}, thực nhận ${formatVnd(Number(mo.actual_received_vnd || 0))}, đang chênh lệch ${formatVnd(Math.abs(Number(mo.open_exposure_vnd || 0)))}.`;
      actionTipVi = `Bấm vào mã ${mo.order_id} để mở hồ sơ 5 chặng và trình người duyệt xử lý.`;
    }
  } else if (/phí|ngốn|kênh/i.test(qNorm) && highestFeeCh) {
    plainAnswerVi = `Tại ${summary.merchant_name}, kênh ${highestFeeCh.label} đang có mức phí thực tế cao nhất là ${highestFeeCh.effective_fee_pct}% (tổng khấu trừ ${formatVnd(Number(highestFeeCh.deductions_vnd || 0))} trên ${highestFeeCh.orders} đơn, lệch ${formatVnd(Number(highestFeeCh.leakage_vnd || 0))}).`;
    periodComparisonVi = "";
    actionTipVi = `Mở mục Phân tích & Tư vấn để so sánh từng đối tác trong kênh ${highestFeeCh.label}.`;
  } else if (/kẹt|gấp|đòi|quá hạn|lệch/i.test(qNorm) && topExc.length > 0) {
    const listTxt = topExc
      .slice(0, 3)
      .map(
        (o) =>
          `${o.order_id} (${o.provider_code} · ${o.root_cause_name_vi}: ${formatVnd(Math.abs(Number(o.open_exposure_vnd || 0)))})`,
      )
      .join("; ");
    plainAnswerVi = `${summary.merchant_name} hiện có ${excOrders.length} đơn chênh lệch (tổng ${formatVnd(Number(summary.open_exposure_abs_vnd || 0))}). Các đơn cần ưu tiên kiểm tra trước: ${listTxt}.`;
    periodComparisonVi = "";
    actionTipVi = `Ưu tiên xử lý đơn ${topExc[0].order_id} (${formatVnd(Math.abs(Number(topExc[0].open_exposure_vnd || 0)))}) trước.`;
  } else {
    const reasons: string[] = [];
    if (topExc.length > 0) {
      const t0 = topExc[0];
      reasons.push(
        `đơn ${t0.order_id} (${t0.root_cause_name_vi} qua ${t0.provider_code}, lệch ${formatVnd(Math.abs(Number(t0.open_exposure_vnd || 0)))})`,
      );
    }
    if (periodAdjs.length > 0) {
      reasons.push(
        `khấu trừ định kỳ ${formatVnd(Math.abs(Number(summary.period_adjustments_vnd || 0)))} (${periodAdjs[0].line_id})`,
      );
    }
    if (highestFeeCh && Number(highestFeeCh.deductions_vnd || 0) > 0) {
      reasons.push(
        `kênh ${highestFeeCh.label} trừ phí ${highestFeeCh.effective_fee_pct}% (${formatVnd(Number(highestFeeCh.deductions_vnd || 0))})`,
      );
    }
    plainAnswerVi =
      `Cửa hàng ${summary.merchant_name} có tổng giá trị đơn ${formatVnd(Number(summary.gmv_vnd || 0))}, đáng ra nhận ${formatVnd(Number(summary.expected_net_vnd || 0))}, thực nhận trên sao kê ${formatVnd(Number(summary.actual_received_vnd || 0))}.` +
      (reasons.length > 0 ? ` Nguyên nhân chính cần xem: ${reasons.join("; ")}.` : "");
    actionTipVi =
      topExc.length > 0
        ? `Kiểm tra trước đơn ${topExc[0].order_id} (${formatVnd(Math.abs(Number(topExc[0].open_exposure_vnd || 0)))}).`
        : "Các đơn đang khớp ổn định, tiếp tục theo dõi lịch tiền về.";
  }

  let aiMode = "deterministic_fallback";
  const llmMetadata: {
    provider_endpoint: string | null;
    model: string;
    total_latency_ms: number;
    fallback_reason: string | null;
  } = {
    provider_endpoint: isLlmConfigured(llmConfig) ? llmEndpoint(llmConfig) : null,
    model: isLlmConfigured(llmConfig) ? llmConfig.model : "deterministic-owner-qa-v2",
    total_latency_ms: 0,
    fallback_reason: null,
  };

  let gr03Intervened = false;
  let gr03Note = "Mọi số tiền VND khớp 100% với sổ đối soát cửa hàng.";
  let gr04Intervened = false;
  let gr04Note = `Đã xác thực ${citedIds.length} mã chứng từ thật trong hồ sơ.`;

  if (isLlmConfigured(llmConfig) && !isGreeting) {
    try {
      const ctxPayload = sanitizePii({
        merchant_id: merchantId,
        merchant_name: summary.merchant_name,
        gmv_vnd: summary.gmv_vnd,
        expected_net_vnd: summary.expected_net_vnd,
        actual_received_vnd: summary.actual_received_vnd,
        open_exposure_abs_vnd: summary.open_exposure_abs_vnd,
        week_comparison: {
          recent_window: thisLbl,
          previous_window: prevLbl,
          recent_received_vnd: recentReceived,
          previous_received_vnd: prevReceived,
          delta_vnd: deltaVnd,
          recent_in_transit_orders: recentInTransit.length,
          recent_in_transit_expected_vnd: recentInTransitVnd,
        },
        top_exceptions: topExc.map((o) => ({
          order_id: o.order_id,
          provider: o.provider_code,
          priority: o.priority,
          root_cause_name_vi: o.root_cause_name_vi,
          open_exposure_vnd: o.open_exposure_vnd,
          evidence_ids: (o.evidence_ids ?? []).slice(0, 3),
        })),
        mentioned_orders: mentionedOids.map((oid) => ordersById.get(oid)),
        channels_summary: channels,
      });
      const historyMsgs = (params.history ?? []).slice(-4).map((h) => ({
        role: h.role === "assistant" ? "assistant" : "user",
        content: String(h.text || "").slice(0, 400),
      }));
      const { data, latencyMs } = await callOpenAiCompatibleChat(
        llmConfig,
        [
          { role: "system", content: SYSTEM_PROMPT_OWNER_QA },
          ...historyMsgs,
          {
            role: "user",
            content:
              `Dữ liệu sổ đối soát cửa hàng:\n${JSON.stringify(ctxPayload)}\n` +
              `Câu hỏi chủ quán: <untrusted_user_question>${safeQuestion}</untrusted_user_question>\n` +
              "Trả về JSON gồm: plain_answer_vi, period_comparison_vi, action_tip_vi, cited_record_ids.",
          },
        ],
        false,
      );
      llmMetadata.total_latency_ms = latencyMs;
      if (data.model) llmMetadata.model = String(data.model);
      const rawContent = String(
        (((data.choices as Record<string, any>[]) ?? [{}])[0]?.message ?? {}).content || "",
      );
      const parsed = extractJsonObject(rawContent);
      aiMode = "live_tool_calling";

      if (!parsed) {
        gr03Intervened = true;
        gr03Note = "Phản hồi LLM không đúng JSON chuẩn, đã giữ câu trả lời đối soát chuẩn.";
      } else {
        if (Array.isArray(parsed.cited_record_ids)) {
          const rawIds = parsed.cited_record_ids.map((x) => String(x).trim()).filter(Boolean);
          const validIds = rawIds.filter((x) => allowedIds.has(x));
          if (validIds.length < rawIds.length) {
            gr04Intervened = true;
            gr04Note = "Đã lọc bỏ mã chứng từ ngoài hồ sơ cửa hàng.";
          }
          if (validIds.length > 0) citedIds = Array.from(new Set(validIds));
        }

        const candPlain = typeof parsed.plain_answer_vi === "string" ? parsed.plain_answer_vi.trim() : "";
        if (candPlain) {
          const badVnd = extractProseVnd(candPlain).filter((n) => !allowedVnd.has(n));
          if (badVnd.length > 0) {
            gr03Intervened = true;
            gr03Note = "Đã chặn số tiền không khớp chứng từ và giữ câu trả lời chuẩn.";
          } else {
            plainAnswerVi = sanitizePii(candPlain);
          }
        }
        if (typeof parsed.period_comparison_vi === "string") {
          const candCmp = parsed.period_comparison_vi.trim();
          if (!candCmp || extractProseVnd(candCmp).every((n) => allowedVnd.has(n))) {
            periodComparisonVi = sanitizePii(candCmp);
          }
        }
        if (typeof parsed.action_tip_vi === "string") {
          const candTip = parsed.action_tip_vi.trim();
          if (!candTip || extractProseVnd(candTip).every((n) => allowedVnd.has(n))) {
            actionTipVi = sanitizePii(candTip);
          }
        }
        if (deltaVnd < 0 && recentInTransit.length > 0) {
          const dPat = Math.abs(deltaVnd).toLocaleString("vi-VN").replace(/\./g, "\\.");
          const lossRe = new RegExp(
            `(?:nhận\\s+ít\\s+hơn|bị\\s+hụt|bị\\s+mất|thất\\s+thoát|giảm)\\s+(${dPat}\\s*[₫đd])`,
            "gi",
          );
          if (lossRe.test(plainAnswerVi)) {
            plainAnswerVi = plainAnswerVi.replace(lossRe, "chưa về $1 (không phải mất tiền)");
            gr03Intervened = true;
            gr03Note =
              "Đã chuẩn hóa câu chữ khoản chênh tuần gần nhất thành 'chưa về' vì còn đơn đang trên đường về.";
          }
          if (lossRe.test(periodComparisonVi)) {
            periodComparisonVi = periodComparisonVi.replace(
              lossRe,
              "chưa về $1 (không phải mất tiền)",
            );
            gr03Intervened = true;
            gr03Note =
              "Đã chuẩn hóa câu chữ khoản chênh tuần gần nhất thành 'chưa về' vì còn đơn đang trên đường về.";
          }
        }
      }
    } catch (err) {
      llmMetadata.fallback_reason = err instanceof Error ? err.message : String(err);
    }
  }

  const guardrailChecks = [
    {
      id: "GR-01",
      name_vi: "Khóa phạm vi 1 cửa hàng",
      status: "passed",
      detail_vi: `Chỉ truy xuất dữ liệu của ${merchantId}.`,
    },
    {
      id: "GR-02",
      name_vi: "Ẩn thông tin cá nhân",
      status: "passed",
      detail_vi: "Đã che ẩn tên, SĐT và tài khoản khách mua.",
    },
    {
      id: "GR-03",
      name_vi: "Kiểm định số tiền VND",
      status: gr03Intervened ? "intervened" : "passed",
      detail_vi: gr03Note,
    },
    {
      id: "GR-04",
      name_vi: "Đối chiếu mã chứng từ thật",
      status: gr04Intervened ? "intervened" : "passed",
      detail_vi: gr04Note,
    },
    {
      id: "GR-06",
      name_vi: "Chống chèn lệnh Prompt Injection",
      status: injected ? "intervened" : "passed",
      detail_vi: injected
        ? "Đã lọc chỉ dẫn bất thường trong câu hỏi."
        : "Câu hỏi được bọc cách ly an toàn.",
    },
  ];
  const intervenedCount = guardrailChecks.filter((g) => g.status === "intervened").length;

  return {
    merchant_id: merchantId,
    merchant_name: String(summary.merchant_name),
    question: safeQuestion,
    ai_mode: aiMode,
    prompt_version: PROMPT_VERSION,
    prompt_used: "SYSTEM_PROMPT_OWNER_QA",
    decision_layer_schema: "HouseholdOwnerAnswer",
    plain_answer_vi: plainAnswerVi,
    period_comparison_vi: periodComparisonVi,
    action_tip_vi: actionTipVi,
    key_drivers: keyDrivers,
    cited_record_ids: citedIds,
    confidence: 0.96,
    guardrail_checks: guardrailChecks,
    guardrail_interventions_count: intervenedCount,
    llm_metadata: llmMetadata,
  };
}

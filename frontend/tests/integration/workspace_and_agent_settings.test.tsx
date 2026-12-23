import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRoutes } from "../../src/app/routes";
import { AppProviders } from "../../src/providers/AppProviders";
import { createAppQueryClient } from "../../src/shared/query/queryClient";

const MOCK_WORKSPACE = {
  as_of_date: "2026-12-02",
  golden_orders: [
    {
      order_id: "ORD-00047",
      merchant_id: "MCH-018",
      label_vi: "COD quá hạn 78 ngày (P1)",
      label_en: "COD 78d Overdue (P1)",
      scenario: "COD_NOT_REMITTED",
    },
    {
      order_id: "ORD-02186",
      merchant_id: "MCH-018",
      label_vi: "Sau 17:00 Cut-off · Chờ về (P4)",
      label_en: "After 17:00 Cut-off · Wait (P4)",
      scenario: "IN_TRANSIT",
    },
  ],
  merchant: {
    merchant_id: "MCH-018",
    merchant_name: "Organic Góc Bếp",
    legal_name: "HKD Organic Góc Bếp",
    industry_name: "Thực phẩm sạch",
    business_type_vi: "Hộ kinh doanh",
    city: "TP.HCM",
    district: "Quận 3",
    bank_name: "VPBank",
    account_masked: "****8812",
    vat_registered: true,
  },
  kpis: {
    total_orders: 59,
    matched_orders: 51,
    exception_orders: 8,
    match_rate_pct: "86.44",
    gmv_vnd: 29840000,
    expected_net_vnd: 28100000,
    actual_received_vnd: 24957200,
    open_exposure_abs_vnd: 3142800,
    total_deductions_vnd: 1740000,
    effective_fee_pct: "5.83",
    avg_settlement_days: 3.4,
    chargeback_urgent_count: 0,
    p0_count: 1,
    p1_count: 2,
    pending_approvals: 2,
    aml_alert_count: 1,
  },
  aging: {
    "0-7d": { count: 2, exposure_vnd: 350000 },
    "8-30d": { count: 4, exposure_vnd: 1500000 },
    "31-60d": { count: 1, exposure_vnd: 874340 },
    "60d+": { count: 1, exposure_vnd: 418460 },
  },
  sme_lending: { locked: true, verified_revenue_vnd: null },
  channels_6: [
    {
      key: "cod",
      label: "COD Giao vận",
      orders: 18,
      gmv_vnd: 9200000,
      expected_vnd: 8650000,
      received_vnd: 8231540,
      deductions_vnd: 550000,
      effective_fee_pct: "5.98",
      match_rate_pct: "94.44",
      avg_settlement_days: 7.2,
      leakage_vnd: 418460,
      exceptions: 1,
    },
  ],
  vpbank_fit: [
    {
      product: "VPBank MerchantQR (QR động gắn mã đơn)",
      action_type: "CHANGE_PROVIDER",
      action_label_vi: "Đổi sang QR động theo từng đơn",
      is_market_first: false,
      priority: "Cao",
      market_best_vi: "Dùng mã QR động theo đơn.",
      vpbank_closest_vi: "Tự động khớp 100% nội dung chuyển khoản.",
      better_choice_condition_vi: "Tốt hơn ngay khi có từ 20+ đơn chuyển khoản/tháng.",
      fee_note: "Giả định minh họa.",
    },
  ],
  non_sales_lines: [
    {
      statement_line_id: "BNK-000902",
      booking_date: "2026-12-01",
      amount_vnd: 80000,
      category: "INTEREST",
      category_vi: "Lãi tiền gửi ngân hàng",
      aml_risk: "low",
      description: "TRA LAI TIEN GUI",
      advisory_vi: "Ghi nhận thu nhập tài chính, tách khỏi doanh thu bán hàng.",
    },
  ],
  period_adjustments: [],
  orders: [
    {
      order_id: "ORD-00047",
      merchant_id: "MCH-018",
      merchant_name: "Organic Góc Bếp",
      channel_code: "WEB",
      channel_group: "cod",
      channel_group_vi: "COD (Giao vận)",
      method_code: "COD",
      provider_code: "JNT",
      channel_order_ref: "WEB-00047",
      order_time: "2026-09-02T11:05:28+07:00",
      customer_payable_vnd: 436000,
      contractual_net_vnd: 418460,
      actual_received_vnd: 0,
      open_exposure_vnd: 418460,
      expected_payout_date: "2026-09-14",
      overdue_days: 78,
      root_cause_code: "COD_NOT_REMITTED",
      root_cause_name_vi: "Quá hạn nộp tiền COD",
      is_exception: true,
      priority: "P1",
      requires_two_approvers: false,
    },
    {
      order_id: "ORD-02186",
      merchant_id: "MCH-018",
      merchant_name: "Organic Góc Bếp",
      channel_code: "WEB",
      channel_group: "cod",
      channel_group_vi: "COD (Giao vận)",
      method_code: "COD",
      provider_code: "GHTK",
      channel_order_ref: "WEB-02186",
      order_time: "2026-11-21T18:58:13+07:00",
      customer_payable_vnd: 134000,
      contractual_net_vnd: 120990,
      actual_received_vnd: 0,
      open_exposure_vnd: 0,
      expected_payout_date: "2026-12-02",
      overdue_days: 0,
      root_cause_code: "IN_TRANSIT",
      root_cause_name_vi: "Trong hạn quyết toán SLA",
      is_exception: false,
      priority: "P4",
      requires_two_approvers: false,
    },
  ],
};

describe("Frontend Workspace & Deliverable #8 Custom API Settings Integration", () => {
  const capturedHeaders: Record<string, string>[] = [];

  beforeEach(() => {
    capturedHeaders.length = 0;
    window.sessionStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      capturedHeaders.push(hdrs);

      const jsonResp = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

      if (url.includes("/api/v1/merchants/MCH-018/ingest-bundle")) {
        return jsonResp({
          batch_id: "BTC-TEST2400",
          mode: "btc_bundle",
          files_received: ["sales_orders.csv", "payments.csv", "bank_statement.csv"],
          file_stats: [
            { filename: "sales_orders.csv", table: "sales_orders", rows: 2400 },
            { filename: "payments.csv", table: "payments", rows: 2397 },
            { filename: "bank_statement.csv", table: "bank_statement", rows: 2019 },
          ],
          total_merchants: 40,
          total_orders: 2400,
          total_exceptions: 210,
          merchant_id: "MCH-018",
          workspace: MOCK_WORKSPACE,
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/uploaded-orders")) {
        return jsonResp({ merchant_id: "MCH-018", removed_count: 2 });
      }

      if (url.includes("/api/v1/merchants/MCH-018/ingest")) {
        return jsonResp({
          batch_id: "BAT-TEST999",
          merchant_id: "MCH-018",
          filename: "sample.csv",
          ingested_count: 2,
          exception_count: 1,
          clean_or_wait_count: 1,
          total_exposure_vnd: 1428250,
          orders: [
            {
              order_id: "ORD-XLSX-904",
              merchant_id: "MCH-018",
              merchant_name: "Organic Góc Bếp",
              channel_code: "WEB",
              channel_group: "ewallet",
              channel_group_vi: "Ví điện tử & QR cổng",
              method_code: "EWALLET",
              provider_code: "VNPAY",
              channel_order_ref: "VNPAY-904",
              order_time: "2026-11-18T09:30:00",
              customer_payable_vnd: 1450000,
              contractual_net_vnd: 1428250,
              actual_received_vnd: 2856500,
              open_exposure_vnd: -1428250,
              expected_payout_date: "2026-11-20",
              overdue_days: 11,
              root_cause_code: "DUPLICATE_CAPTURE",
              root_cause_name_vi: "Thu trùng giao dịch / giữ thừa tiền khách",
              is_exception: true,
              priority: "P0",
              requires_two_approvers: true,
            },
            {
              order_id: "ORD-XLSX-902",
              merchant_id: "MCH-018",
              merchant_name: "Organic Góc Bếp",
              channel_code: "WEB",
              channel_group: "cod",
              channel_group_vi: "COD (Giao vận)",
              method_code: "COD",
              provider_code: "GHTK",
              channel_order_ref: "GHTK-902",
              order_time: "2026-12-01T18:40:00",
              customer_payable_vnd: 420000,
              contractual_net_vnd: 402700,
              actual_received_vnd: 0,
              open_exposure_vnd: 0,
              expected_payout_date: "2026-12-09",
              overdue_days: 0,
              root_cause_code: "IN_TRANSIT",
              root_cause_name_vi: "Trong hạn quyết toán SLA / sau giờ cut-off 17:00",
              is_exception: false,
              priority: "P4",
              requires_two_approvers: false,
            },
          ],
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/orders/ORD-XLSX-904/investigate")) {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const createProp = Boolean(body.create_proposal);
        return jsonResp({
          investigation: {
            order_id: "ORD-XLSX-904",
            merchant_id: "MCH-018",
            merchant_name: "Organic Góc Bếp",
            actor: "Nguyễn Lan Anh (Kế toán)",
            question: "",
            ai_mode: "deterministic_fallback",
            prompt_version: "v2.0-hack4biz",
            rule_version: "btc-v2.1-int-vnd",
            abstained: false,
            pii_masked: true,
            readonly_tools_used: 6,
            root_cause_code: "DUPLICATE_CAPTURE",
            root_cause_name_vi: "Thu trùng giao dịch / giữ thừa tiền khách",
            priority: "P0",
            is_exception: true,
            default_owner_vi: "Kế toán cửa hàng",
            customer_payable_vnd: 1450000,
            contractual_net_vnd: 1428250,
            actual_received_vnd: 2856500,
            open_exposure_vnd: -1428250,
            expected_payout_date: "2026-11-20",
            grace_limit_date: "2026-11-23",
            requires_two_approvers: true,
            confidence: 0.96,
            cited_evidence_ids: ["ORD-XLSX-904", "CTR-UPL-EWALLET", "PAY-UPL-X-904", "BNK-UPL-X-904"],
            summary_vi: "Đơn ORD-XLSX-904 phát hiện thu trùng 1.428.250 ₫ qua VNPAY.",
            explanation_vi: "Lõi luật xác nhận thực nhận 2.856.500 ₫ vượt mức phải nhận 1.428.250 ₫.",
            recommended_action_vi: "Hoàn tiền khách hàng sau khi duyệt 2 cấp.",
            approval_note_vi: "Bắt buộc 2 cấp phê duyệt.",
            claim_draft_vi: "Đề nghị VNPAY phối hợp hoàn giao dịch trùng ORD-XLSX-904.",
            tool_trace: [
              {
                step: 1,
                tool_name: "tool_get_order",
                mode: "READ_ONLY",
                arguments: { order_id: "ORD-XLSX-904" },
                status: "ok",
                duration_ms: 1,
                cited_records: ["ORD-XLSX-904"],
                summary: "Đã đọc hồ sơ đơn hàng tải lên",
                output_preview: { order_id: "ORD-XLSX-904" },
              },
              {
                step: 2,
                tool_name: "tool_get_bank_txns",
                mode: "READ_ONLY",
                arguments: { order_id: "ORD-XLSX-904" },
                status: "ok",
                duration_ms: 1,
                cited_records: ["BNK-UPL-X-904"],
                summary: "Sao kê ghi có 2.856.500 ₫",
                output_preview: { statement_line_id: "BNK-UPL-X-904" },
              },
            ],
            llm_metadata: {
              provider_endpoint: null,
              model: "deterministic-engine-v2",
              tool_rounds: 0,
              total_latency_ms: 2,
              fallback_reason: null,
            },
          },
          approval: createProp
            ? {
                approval_id: "APR-XLSX-904",
                status: "PENDING",
                required_approvers: 2,
              }
            : null,
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/orders/ORD-02186")) {
        return jsonResp({
          summary: {
            ...MOCK_WORKSPACE.orders[1],
            grace_limit_date: "2026-12-03",
            root_cause_definition_vi: "Trong hạn SLA",
            default_action_vi: "NO ACTION / WAIT",
            default_owner_vi: "Kế toán",
            contract_id: "CTR-0210",
            evidence_ids: ["ORD-02186", "CTR-0210"],
            buyer_masked: { name: "Trần T. ***", phone: "09******12", city: "TP.HCM" },
          },
          money_timeline: [
            { step: 1, title: "Đơn bán", status: "ok", amount_vnd: 134000, detail: "WEB" },
          ],
          existing_approvals: [],
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/orders/ORD-00047/investigate")) {
        return jsonResp({
          investigation: {
            order_id: "ORD-00047",
            merchant_id: "MCH-018",
            merchant_name: "Organic Góc Bếp",
            actor: "Nguyễn Lan Anh (Kế toán)",
            question: "",
            ai_mode: "live_tool_calling",
            prompt_version: "v2.0-hack4biz",
            rule_version: "btc-v2.1-int-vnd",
            abstained: false,
            pii_masked: true,
            readonly_tools_used: 2,
            root_cause_code: "COD_NOT_REMITTED",
            root_cause_name_vi: "Quá hạn nộp tiền COD",
            priority: "P1",
            is_exception: true,
            default_owner_vi: "Giao vận",
            customer_payable_vnd: 436000,
            contractual_net_vnd: 418460,
            actual_received_vnd: 0,
            open_exposure_vnd: 418460,
            expected_payout_date: "2026-09-14",
            grace_limit_date: "2026-09-15",
            requires_two_approvers: false,
            confidence: 0.97,
            cited_evidence_ids: ["ORD-00047", "CTR-0211", "SHP-000003"],
            summary_vi: "Đơn ORD-00047 quá hạn COD J&T 418.460 ₫.",
            explanation_vi: "Đã gọi tool kiểm tra vận đơn SHP-000003 và hợp đồng CTR-0211.",
            recommended_action_vi: "Đối soát vận đơn SHP-000003 với J&T.",
            approval_note_vi: "Cần 1 cấp phê duyệt.",
            claim_draft_vi: "Đề nghị J&T thanh toán 418.460 ₫.",
            tool_trace: [
              {
                step: 1,
                tool_name: "tool_get_carrier_cod",
                mode: "READ_ONLY",
                arguments: { order_id: "ORD-00047" },
                status: "ok",
                duration_ms: 2,
                cited_records: ["SHP-000003"],
                summary: "Vận đơn JNT00000002 pending",
                output_preview: { found: true },
              },
              {
                step: 2,
                tool_name: "tool_get_reconciliation_verdict",
                mode: "READ_ONLY",
                arguments: { order_id: "ORD-00047" },
                status: "ok",
                duration_ms: 1,
                cited_records: ["CTR-0211"],
                summary: "Phán quyết P1 418.460 ₫",
                output_preview: { open_exposure_vnd: 418460 },
              },
            ],
            llm_metadata: {
              provider_endpoint: "https://api.openai.com/v1/chat/completions",
              model: "gpt-4o-mini",
              tool_rounds: 2,
              total_latency_ms: 310,
              fallback_reason: null,
            },
          },
          approval: null,
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/orders/ORD-00047")) {
        return jsonResp({
          summary: {
            ...MOCK_WORKSPACE.orders[0],
            grace_limit_date: "2026-09-15",
            root_cause_definition_vi: "Quá hạn COD",
            default_action_vi: "Đòi COD",
            default_owner_vi: "Giao vận",
            contract_id: "CTR-0211",
            evidence_ids: ["ORD-00047", "CTR-0211", "SHP-000003"],
            buyer_masked: { name: "Lê V. ***", phone: "09******88", city: "TP.HCM" },
          },
          money_timeline: [
            { step: 1, title: "Đơn bán", status: "ok", amount_vnd: 436000, detail: "WEB" },
          ],
          existing_approvals: [],
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/advisory")) {
        return jsonResp({
          merchant_id: "MCH-018",
          merchant_name: "Organic Góc Bếp",
          ai_mode: "live_tool_calling",
          prompt_version: "v2.1-hack4biz",
          prompt_used: "SYSTEM_PROMPT_ADVISORY",
          focus_question: "",
          headline_vi: "Ưu tiên xử lý kênh COD Giao vận đang lệch 418.460 ₫.",
          channel_diagnosis_vi: "Kênh COD Giao vận có phí thực tế 5.98% và tốc độ tiền về 7.2 ngày.",
          vpbank_recommendation_vi: "Giữ kênh bán và gom đầu nhận về VPBank NEOBiz.",
          vpbank_better_condition_vi: "VPBank tốt hơn khi gom toàn bộ bảng kê về 1 đầu nhận.",
          disclaimer_vi: "Giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank (Roadmap).",
          guardrail_checks: [
            {
              id: "GR-03",
              name_vi: "Khóa số tiền VND trong tư vấn",
              status: "passed",
              detail_vi: "Khớp 100%.",
            },
          ],
          guardrail_interventions_count: 0,
          llm_metadata: {
            provider_endpoint: "https://api.openai.com/v1/chat/completions",
            model: "gpt-4o-mini",
            total_latency_ms: 420,
            fallback_reason: null,
          },
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/approvals")) {
        if ((init?.method ?? "GET").toUpperCase() === "POST") {
          return jsonResp({
            approval: {
              approval_id: "APR-XLSX-904",
              proposal_id: "PROP-MCH-018-ORD-XLSX-904",
              merchant_id: "MCH-018",
              order_id: "ORD-XLSX-904",
              required_approvers: 2,
              approver_1: null,
              approver_1_at: null,
              approver_2: null,
              approver_2_at: null,
              status: "PENDING",
              closure_proof_ref: null,
              reject_reason: null,
              proposal: {
                proposal_id: "PROP-MCH-018-ORD-XLSX-904",
                merchant_id: "MCH-018",
                order_id: "ORD-XLSX-904",
                root_cause_code: "DUPLICATE_CAPTURE",
                root_cause_name_vi: "Thu trùng giao dịch / giữ thừa tiền khách",
                priority: "P0",
                amount_at_stake_vnd: 1428250,
                recommended_action: "Hoàn tiền khách hàng sau khi duyệt 2 cấp.",
                required_approvers: 2,
                source_record_ids: ["ORD-XLSX-904"],
              },
              created_at: "2026-12-02T10:00:00Z",
              updated_at: "2026-12-02T10:00:00Z",
            },
          });
        }
        return jsonResp({
          merchant_id: "MCH-018",
          count: 0,
          approvals: [],
        });
      }

      if (url.includes("/api/v1/merchants/MCH-018/workspace")) {
        return jsonResp(MOCK_WORKSPACE);
      }

      if (url.includes("/api/v1/merchants")) {
        return jsonResp({
          count: 1,
          merchants: [
            {
              merchant_id: "MCH-018",
              merchant_name: "Organic Góc Bếp",
              industry_name: "Thực phẩm sạch",
              business_type_vi: "Hộ kinh doanh",
              city: "TP.HCM",
              account_masked: "****8812",
            },
          ],
        });
      }

      if (url.includes("/api/v1/agent/spec")) {
        return jsonResp({
          prompt_version: "v2.0-hack4biz",
          rule_engine_version: "btc-v2.1-int-vnd",
          readonly_tools_count: 8,
          write_tools_count: 0,
          model_parameters: { temperature: 0 },
          system_prompt_investigation: "Bạn là RevGuard — AI Agent Đối soát",
          system_prompt_advisory: "Tư vấn VPBank",
          tools: [
            {
              type: "function",
              function: {
                name: "tool_get_order",
                description: "Đọc thông tin đơn hàng",
                parameters: { type: "object" },
              },
            },
          ],
          guardrails: [{ id: "GR-01", name: "Tenant Isolation", mechanism: "HTTP 403" }],
        });
      }

      if (url.includes("/api/v1/agent/test-connection")) {
        return jsonResp({
          ok: true,
          endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
          requested_model: "gemini-3.1-flash-lite",
          responded_model: "gemini-3.1-flash-lite",
          latency_ms: 245,
          tool_calling_supported: true,
          called_tools: ["tool_get_order"],
          assistant_preview: "",
          prompt_version: "v2.0-hack4biz",
        });
      }

      return jsonResp({});
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens Blank-Slate 4-step Excel walkthrough by default, runs Rules -> 8-Tool Offline AI -> Maker-Checker", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(appRoutes, { initialEntries: ["/"] });
    render(
      <AppProviders queryClient={createAppQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    // Step 0: Blank slate starts at 0 orders and highlights built-in AI mode
    expect(
      await screen.findByRole("heading", { name: /Chưa có đơn hàng nào/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Trợ lý AI đang chạy chế độ nội bộ/i)).toBeInTheDocument();

    // Upload a single CSV file -> Step 1 Raw Preview appears before Rules Engine
    const csvContent = [
      "order_id,channel,provider,external_ref,order_timestamp,order_value_vnd,actual_received_vnd",
      "ORD-XLSX-904,ewallet,VNPAY,VNPAY-904,2026-11-18 09:30:00,1450000,2874480",
      "ORD-XLSX-902,cod,GHTK,GHTK-902,2026-12-01 18:40:00,420000,0",
    ].join("\n");
    const file = new File([csvContent], "sample.csv", { type: "text/csv" });
    const fileInput = screen.getByLabelText(/Chọn file bảng kê Excel, nhiều file CSV hoặc tệp SQLite/i);
    await user.upload(fileInput, file);

    expect(await screen.findByText(/Bước 1 · CSV/i)).toBeInTheDocument();
    expect(screen.getByText(/ORD-XLSX-904/)).toBeInTheDocument();

    // Step 2: Run Deterministic Rules Engine (0% AI)
    await user.click(
      screen.getByRole("button", { name: /Bước 2: Soát tiền theo hợp đồng/i }),
    );
    expect(await screen.findByText(/Bước 2 · BAT-TEST999/i)).toBeInTheDocument();

    // Step 3: Run 8-Tool Offline AI Agent on P0 order
    await user.click(screen.getByRole("button", { name: /Nhờ AI kiểm tra/i }));
    expect(await screen.findByText(/Chế độ nội bộ \(chưa gắn API\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Xem hồ sơ đơn hàng/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Soát sao kê ngân hàng/i)).toBeInTheDocument();

    // Step 4: Submit to 2-Level Maker-Checker
    await user.click(
      screen.getByRole("button", {
        name: /Bước 4: Gửi người duyệt \(cần 2 người ký\)/i,
      }),
    );
    expect(await screen.findByText(/Bước 4: Đã tạo phiếu duyệt/i)).toBeInTheDocument();
    expect(screen.getAllByText(/APR-XLSX-904/).length).toBeGreaterThanOrEqual(1);
  });

  it("uploads multi-file BTC dataset folder from blank slate, runs 13-table compilation, blocks P4 claim, and runs AI on ORD-00047", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(appRoutes, { initialEntries: ["/"] });
    render(
      <AppProviders queryClient={createAppQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(await screen.findByText(/Organic Góc Bếp/)).toBeInTheDocument();
    // Old 40-merchant static tab and duplicate "Tải bảng kê" nav item must both be absent
    expect(screen.queryByRole("tab", { name: /Dữ liệu mẫu 40 cửa hàng/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Tải bảng kê/i })).not.toBeInTheDocument();

    // Upload multiple BTC CSV files via folder/multi-file input
    const btcFiles = [
      new File(["order_id\nORD-00047"], "sales_orders.csv", { type: "text/csv" }),
      new File(["payment_id\nPAY-000045"], "payments.csv", { type: "text/csv" }),
      new File(["statement_line_id\nBNK-0001"], "bank_statement.csv", { type: "text/csv" }),
    ];
    const fileInput = screen.getByLabelText(/Chọn file bảng kê Excel, nhiều file CSV hoặc tệp SQLite/i);
    await user.upload(fileInput, btcFiles);

    // Step 1 BTC bundle checklist appears
    expect(await screen.findByText(/Bước 1 · Bộ dữ liệu BTC/i)).toBeInTheDocument();
    expect(screen.getByText(/3 tệp đã nhận diện/i)).toBeInTheDocument();

    // Step 2: Compile BTC bundle -> shows 40-merchant workspace with concise ageing strip & clean Đối soát page
    await user.click(
      screen.getByRole("button", { name: /Bước 2: Ghép bảng & soát tiền theo hợp đồng/i }),
    );
    expect(await screen.findByText(/Bước 2 · BTC-TEST2400/i)).toBeInTheDocument();
    expect(screen.getByText(/Thời gian quá hạn:/i)).toBeInTheDocument();

    // Click P1 golden case ORD-00047 -> runs AI inline and shows 8-tool checklist + responsible team
    await user.click(screen.getByRole("button", { name: /ORD-00047 · Trễ tiền thu hộ/i }));
    expect(await screen.findByText(/AI đang hoạt động/i)).toBeInTheDocument();
    expect(screen.getByText(/Bộ phận phụ trách:/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Đối chiếu vận đơn giao hàng/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Lấy kết quả chênh lệch đã tính/i)).toBeInTheDocument();

    // Open P4 ORD-02186 in 5-stage Drawer -> claim button must be disabled!
    await user.click(screen.getByRole("button", { name: /^ORD-02186$/ }));
    const lockedBtn = await screen.findByRole("button", {
      name: /Chưa cần khiếu nại/i,
    });
    expect(lockedBtn).toBeDisabled();

    // Close drawer, navigate to dedicated Phân tích & Tư vấn tab -> verify concise VPBank Fit, AI Advisory & 6-channel metrics
    await user.keyboard("{Escape}");
    await user.click(screen.getAllByRole("link", { name: /^Phân tích & Tư vấn$/i })[0]);
    expect(await screen.findByText(/VPBank MerchantQR/i)).toBeInTheDocument();
    expect(screen.getByText(/Dùng mã QR động theo đơn\./i)).toBeInTheDocument();
    expect(screen.getByText(/Tốt hơn khi:/i)).toBeInTheDocument();

    // Run live AI Channel Advisory (SYSTEM_PROMPT_ADVISORY) right on the dedicated Insights tab
    await user.click(screen.getByRole("button", { name: /Phân tích 6 kênh/i }));
    expect(await screen.findByText(/Ưu tiên xử lý kênh COD Giao vận/i)).toBeInTheDocument();

    // Switch to 6-channel Analyze tab -> verify match rate, effective fee %, and settlement speed
    await user.click(screen.getByRole("tab", { name: /Theo 6 kênh bán \(1\)/i }));
    expect(await screen.findByText(/94\.44%/)).toBeInTheDocument();
    expect(screen.getByText(/5\.98% GMV/)).toBeInTheDocument();
    expect(screen.getByText(/7\.2 ngày/)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Ngoài bán hàng & Điều chỉnh kỳ \(1\)/i }));
    expect(await screen.findByText(/Lãi tiền gửi ngân hàng/i)).toBeInTheDocument();

    // Navigate to Approvals tab, then return to Đối soát -> uploaded BTC data MUST persist!
    await user.click(screen.getByRole("link", { name: /Duyệt xử lý/i }));
    expect(await screen.findByRole("heading", { name: /Duyệt xử lý/i })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /^Đối soát$/i }));
    expect(await screen.findByText(/Bước 2 · BTC-TEST2400/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Đối chiếu vận đơn giao hàng/i)).toBeInTheDocument();

    // Explicit reset clears back to blank Step 1
    await user.click(screen.getByRole("button", { name: /Làm mới từ đầu/i }));
    expect(await screen.findByText(/Chưa có đơn hàng nào/i)).toBeInTheDocument();
  });

  it("configures custom Gemini API in Settings tab, probes live tool-calling, and toggles VI/EN", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(appRoutes, { initialEntries: ["/settings"] });
    render(
      <AppProviders queryClient={createAppQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(await screen.findByText(/8 nguồn chỉ đọc · 0 quyền ghi/)).toBeInTheDocument();

    // Open CustomSelect combobox and choose Google Gemini
    const presetCombobox = screen.getByRole("combobox", {
      name: /Nhà cung cấp \/ Chế độ chạy/i,
    });
    await user.click(presetCombobox);
    await user.click(screen.getByRole("option", { name: /Gemini/i }));

    const keyInput = screen.getByLabelText(/^API Key/i);
    await user.clear(keyInput);
    await user.type(keyInput, "AIzaSyCustomHack4BizKey");

    await user.click(screen.getByRole("button", { name: /Kiểm tra kết nối AI/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Kết nối thành công tới gemini-3.1-flash-lite/i),
      ).toBeInTheDocument();
    });

    const probeCallHeader = capturedHeaders.find(
      (h) => h["X-RevGuard-LLM-Key"] === "AIzaSyCustomHack4BizKey",
    );
    expect(probeCallHeader).toBeDefined();
    expect(probeCallHeader?.["X-RevGuard-LLM-Model"]).toBe("gemini-3.1-flash-lite");

    // Switch segmented inspector tab to Hướng dẫn AI
    await user.click(screen.getByRole("tab", { name: /Hướng dẫn AI/i }));
    expect(await screen.findByText(/Bạn là RevGuard — AI Agent Đối soát/i)).toBeInTheDocument();

    // Toggle VI -> EN
    await user.click(screen.getByRole("button", { name: /Chuyển đổi ngôn ngữ/i }));
    expect(
      await screen.findByRole("heading", { name: /^AI Assistant$/i }),
    ).toBeInTheDocument();
  });
});

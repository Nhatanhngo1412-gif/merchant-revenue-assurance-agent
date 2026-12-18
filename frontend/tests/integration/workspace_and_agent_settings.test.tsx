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
    p0_count: 1,
    p1_count: 2,
    pending_approvals: 2,
    aml_alert_count: 1,
  },
  sme_lending: { locked: true, verified_revenue_vnd: null },
  channels_6: [
    {
      key: "cod",
      label: "COD Giao vận",
      orders: 18,
      gmv_vnd: 9200000,
      expected_vnd: 8650000,
      leakage_vnd: 418460,
      exceptions: 1,
    },
  ],
  vpbank_fit: [
    {
      product: "VPBank MerchantQR (QR động gắn mã đơn)",
      is_market_first: false,
      priority: "Cao",
      market_best_vi: "Dùng mã QR động theo đơn.",
      vpbank_closest_vi: "Tự động khớp 100% nội dung chuyển khoản.",
      fee_note: "Giả định minh họa.",
    },
  ],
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
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      capturedHeaders.push(hdrs);

      const jsonResp = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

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
          requested_model: "gemini-2.5-flash",
          responded_model: "gemini-2.5-flash",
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

  it("renders ledger, blocks claims on P4 after-cutoff order, and runs 8-tool Agent trace on P1 order", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(appRoutes, { initialEntries: ["/"] });
    render(
      <AppProviders queryClient={createAppQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(await screen.findByText(/Organic Góc Bếp/)).toBeInTheDocument();

    // Open P4 after-cutoff order ORD-02186 via golden button -> claim button must be disabled!
    const waitGoldenBtn = screen.getByRole("button", { name: /ORD-02186 · Sau 17:00/i });
    await user.click(waitGoldenBtn);

    const lockedBtn = await screen.findByRole("button", {
      name: /Khóa khiếu nại giả/i,
    });
    expect(lockedBtn).toBeDisabled();

    // Close drawer and investigate P1 COD order ORD-00047
    await user.click(screen.getByRole("button", { name: /Đóng/i }));
    await user.click(screen.getByRole("button", { name: /ORD-00047 · COD/i }));

    const runBtn = await screen.findByRole("button", {
      name: /Chạy Agent Điều tra \(8 Tools\)/i,
    });
    await user.click(runBtn);

    expect(
      await screen.findByText(/LIVE TOOL-CALL · gpt-4o-mini/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/#1 tool_get_carrier_cod/)).toBeInTheDocument();
    expect(screen.getByText(/#2 tool_get_reconciliation_verdict/)).toBeInTheDocument();
  });

  it("configures custom Gemini API in Settings tab, probes live tool-calling, and toggles VI/EN", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(appRoutes, { initialEntries: ["/settings"] });
    render(
      <AppProviders queryClient={createAppQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(await screen.findByText(/v2.0-hack4biz · 8 READ \/ 0 WRITE/)).toBeInTheDocument();

    // Open CustomSelect combobox and choose Google Gemini
    const presetCombobox = screen.getByRole("combobox", {
      name: /Nhà cung cấp \/ Chế độ chạy Agent/i,
    });
    await user.click(presetCombobox);
    await user.click(screen.getByRole("option", { name: /Gemini/i }));

    const keyInput = screen.getByLabelText(/^API Key/i);
    await user.clear(keyInput);
    await user.type(keyInput, "AIzaSyCustomHack4BizKey");

    await user.click(screen.getByRole("button", { name: /Test Kết nối & Tool-Calling/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Kết nối thành công tới gemini-2.5-flash/i),
      ).toBeInTheDocument();
    });

    const probeCallHeader = capturedHeaders.find(
      (h) => h["X-RevGuard-LLM-Key"] === "AIzaSyCustomHack4BizKey",
    );
    expect(probeCallHeader).toBeDefined();
    expect(probeCallHeader?.["X-RevGuard-LLM-Model"]).toBe("gemini-2.5-flash");

    // Switch segmented inspector tab to System Prompt
    await user.click(screen.getByRole("tab", { name: /System Prompt/i }));
    expect(await screen.findByText(/Bạn là RevGuard — AI Agent Đối soát/i)).toBeInTheDocument();

    // Toggle VI -> EN
    await user.click(screen.getByRole("button", { name: /Chuyển đổi ngôn ngữ/i }));
    expect(
      await screen.findByText(/Tool-Calling AI Agent & Custom LLM API Settings/i),
    ).toBeInTheDocument();
  });
});

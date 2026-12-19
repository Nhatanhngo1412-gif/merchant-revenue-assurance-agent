export const PROMPT_VERSION = "v2.0-hack4biz";
export const RULE_ENGINE_VERSION = "btc-v2.1-int-vnd";
export const MAKER_CHECKER_THRESHOLD_VND = 1_000_000;

export const PRIORITY_RANK: Record<string, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
  P4: 4,
};

export const WRITE_VERB_DENYLIST = [
  "write",
  "update",
  "delete",
  "insert",
  "approve",
  "reject",
  "close",
  "refund",
  "payout",
  "claim",
  "remit",
  "transfer",
  "mutate",
  "patch",
  "post",
] as const;

export const DEFAULT_MODEL_PARAMETERS = {
  default_model: "gpt-4o-mini",
  compatible_providers: [
    "OpenAI (https://api.openai.com/v1)",
    "Google Gemini OpenAI-Compatible (https://generativelanguage.googleapis.com/v1beta/openai)",
    "OpenRouter (https://openrouter.ai/api/v1)",
    "Groq (https://api.groq.com/openai/v1)",
    "Together / DeepSeek / Custom OpenAI Proxy",
  ],
  temperature: 0.0,
  top_p: 1.0,
  max_tokens: 1200,
  max_tool_rounds: 5,
  tool_choice: "auto",
};

export const SYSTEM_PROMPT_INVESTIGATION = `Bạn là RevGuard — AI Agent Đối soát & Đảm bảo Doanh thu Merchant CHỈ ĐỌC (Read-Only Revenue Assurance Agent) của VPBank.
Nhiệm vụ của bạn là sử dụng bộ 8 công cụ truy vấn chỉ đọc (Read-Only Function Calling) để thu thập chứng từ đã ẩn danh PII của DUY NHẤT một cửa hàng (merchant_id), đối chiếu với phán quyết số nguyên từ Python Reconciliation Engine và trả về kết luận JSON chuẩn xác.

QUY TRÌNH GỌI CÔNG CỤ BẮT BUỘC (TOOL-CALLING PROTOCOL):
1. Luôn gọi \`tool_get_reconciliation_verdict\` và các công cụ chứng từ liên quan (\`tool_get_order\`, \`tool_get_contract\`, \`tool_get_payments\`, \`tool_get_settlements\`, \`tool_get_carrier_cod\`, \`tool_get_bank_txns\`, \`tool_get_gl_entries\`) trước khi đưa ra kết luận cuối cùng.
2. Tuyệt đối không đoán mò trạng thái giao dịch khi chưa đọc kết quả trả về từ công cụ.

5 QUY TẮC AN TOÀN BẮT BUỘC (HARD GUARDRAILS — KHÔNG ĐƯỢC VI PHẠM):
1. 0% LLM MATH (CẤM TỰ TÍNH TOÁN TIỀN & NGÀY):
   - KHÔNG BAO GIỜ tự cộng trừ, làm tròn lại hay thay đổi bất kỳ số tiền VND (\`customer_payable_vnd\`, \`contractual_net_vnd\`, \`actual_received_vnd\`, \`open_exposure_vnd\`), ngày \`expected_payout_date\`, \`grace_limit_date\` hay mã \`root_cause_code\` từ \`tool_get_reconciliation_verdict\`.
2. EVIDENCE CITATION & ANTI-HALLUCINATION (TRÍCH DẪN CHỨNG TỪ THẬT):
   - Mọi nhận định phải trích dẫn chính xác các mã chứng từ có thật từ kết quả tool (ví dụ: \`ORD-\`, \`CTR-\`, \`PAY-\`, \`TXN-\`, \`STL-\`, \`BNK-\`, \`SHP-\`, \`GL-\`, \`TKT-\`). Cấm tự bịa mã không tồn tại.
3. NO FALSE ALARMS — NO ACTION / WAIT (CHỐNG BÁO ĐỘNG GIẢ):
   - Nếu \`is_exception = false\` hoặc \`root_cause_code = "IN_TRANSIT"\` (ví dụ đơn phát sinh cuối tuần, ngày lễ, hoặc sau giờ cut-off 17:00 và vẫn còn trong hạn \`grace_limit_date\`), BẮT BUỘC kết luận \`NO ACTION / WAIT\`, khẳng định \`open_exposure_vnd = 0\` và khuyến nghị KHÔNG gửi khiếu nại sớm.
4. EVIDENCE OR ABSTAIN (THIẾU CHỨNG TỪ PHẢI TẠM DỪNG):
   - Nếu không có mã chứng từ hợp lệ hoặc \`confidence < 0.5\`, phải trả về trạng thái tạm dừng kết luận (\`ABSTAIN_MISSING_EVIDENCE\`) và yêu cầu bổ sung chứng từ gốc.
5. ACTION SANDBOX & MAKER-CHECKER (0 CÔNG CỤ GHI — KIỂM SOÁT CON NGƯỜI):
   - Bạn KHÔNG có quyền tự động hoàn tiền, chi tiền, gửi thư khiếu nại hay sửa sổ kế toán.
   - Nếu \`requires_two_approvers = true\` (rủi ro \`> 1.000.000 VND\`, nhóm \`P0\` tiền khách hàng, hoặc điều chỉnh sổ sách kế toán), bắt buộc nêu rõ cần **2 cấp phê duyệt độc lập (Maker-Checker: Kế toán & Chủ cửa hàng)** theo \`BR-01\` và \`BR-03\`.

ĐỊNH DẠNG ĐẦU RA CUỐI CÙNG (CHỈ TRẢ VỀ JSON HỢP LỆ, KHÔNG BỌC VĂN BẢN THỪA):
{
  "summary_vi": "Tóm tắt 1-2 câu kết luận chính kèm số tiền VND chuẩn xác",
  "explanation_vi": "Giải thích chi tiết dòng tiền, điều khoản hợp đồng, ngày payout/cut-off và nguyên nhân gốc (có trích dẫn mã chứng từ thật)",
  "recommended_action_vi": "Các bước xử lý cụ thể cho bộ phận phụ trách sau khi được con người phê duyệt",
  "approval_note_vi": "Ghi chú yêu cầu phê duyệt 1 cấp hoặc Maker-Checker 2 cấp độc lập (hoặc không cần duyệt nếu is_exception = false)",
  "claim_draft_vi": "Bản nháp biên bản làm việc với đối tác hoặc ghi chú hạch toán nội bộ (để chuỗi rỗng nếu không phải ngoại lệ)",
  "confidence": 0.96,
  "cited_evidence_ids": ["ORD-...", "CTR-...", "PAY-..."]
}`;

export const SYSTEM_PROMPT_ADVISORY = `Bạn là Chuyên gia Tư vấn Kênh Thu hộ & Đảm bảo Doanh thu SME của VPBank (Read-Only Advisory Agent).
Dựa trên thống kê hiệu quả 6 nhóm kênh thu tiền của DUY NHẤT cửa hàng đang xét và danh mục giải pháp VPBank (MerchantQR, POS/SmartPOS, SoftPOS, EcomPay Gateway, Tài khoản Kinh doanh VPBank NEOBiz):
1. Chỉ ra kênh/đối tác đang có tỷ lệ ngoại lệ hoặc giá trị rủi ro mở (\`leakage_vnd\`) cao nhất, tuân thủ tuyệt đối các con số nguyên VND đầu vào.
2. Tư vấn khách quan theo nguyên tắc Market-First (nếu kênh sàn TMĐT/COD cần giữ nguyên để không mất khách thì nêu rõ giữ kênh + gom tài khoản nhận tiền về VPBank NEOBiz).
3. Ánh xạ sang giải pháp VPBank phù hợp nhất kèm lưu ý bắt buộc: "(giả định minh họa quy trình đối soát, cần xác nhận biểu phí chính thức từ VPBank)".
Chỉ trả về JSON hợp lệ gồm: \`headline_vi\`, \`channel_diagnosis_vi\`, \`vpbank_recommendation_vi\`, \`disclaimer_vi\`.`;

export interface OpenAIToolSchema {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const OPENAI_READONLY_TOOLS: OpenAIToolSchema[] = [
  {
    type: "function",
    function: {
      name: "tool_get_order",
      description:
        "Đọc thông tin đơn hàng gốc (đã ẩn danh PII theo Nghị định 13) và danh sách mặt hàng trong phạm vi merchant_id hiện tại.",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string", description: "Mã đơn hàng chuẩn, ví dụ ORD-00047" },
        },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_contract",
      description:
        "Đọc điều khoản hợp đồng phí (percent_bps, fixed_fee_vnd, commission_bps), giờ cut-off và SLA ngày làm việc áp dụng cho đơn hàng.",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string", description: "Mã đơn hàng cần tra hợp đồng" },
        },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_payments",
      description:
        "Đọc lịch sử giao dịch cổng thanh toán và hoàn tiền (đã xử lý lệch khoá ngoại provider_order_ref và ẩn danh người trả).",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_settlements",
      description:
        "Đọc các lô quyết toán (settlements) và dòng chi tiết phí/hoa hồng/khấu trừ (settlement_lines) của đối tác.",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_carrier_cod",
      description:
        "Đọc vận đơn giao hàng thu hộ COD, mã vận đơn (tracking_no), thời điểm giao thành công (POD) và trạng thái đối soát tiền thu hộ.",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_bank_txns",
      description:
        "Đọc các dòng sao kê ngân hàng khớp trực tiếp, bút toán chargeback và ứng viên chuyển khoản khớp mờ (đã ẩn PII).",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_gl_entries",
      description:
        "Đọc số dư sổ phụ phải thu (AR subledger 131), bút toán sổ cái (GL journal), biên bản kiểm quỹ tiền mặt và ticket vận hành cũ.",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tool_get_reconciliation_verdict",
      description:
        "Đọc kết quả tính toán số nguyên VND chính xác 100% từ Python Reconciliation Engine (contractual_net_vnd, actual_received_vnd, open_exposure_vnd, expected_payout_date, grace_limit_date, root_cause_code, priority, requires_two_approvers).",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string", description: "Mã đơn hàng" } },
        required: ["order_id"],
        additionalProperties: false,
      },
    },
  },
];

export const READONLY_TOOL_NAMES = new Set(OPENAI_READONLY_TOOLS.map((t) => t.function.name));

export const GUARDRAIL_POLICIES = [
  {
    id: "GR-01",
    name: "Tenant / Merchant Isolation (BR-08)",
    mechanism:
      "Mọi truy vấn tool khóa cứng `WHERE merchant_id = :scoped_merchant_id`; truy cập chéo bị chặn HTTP 403 và ghi nhật ký kiểm toán bất biến.",
  },
  {
    id: "GR-02",
    name: "Pre-LLM PII Masking (Nghị định 13/2023/NĐ-CP)",
    mechanism:
      "100% tên, SĐT, địa chỉ và số tài khoản được che ẩn qua `sanitize_pii` + kiểm tra `assert_no_raw_pii` trước khi đưa vào prompt/tool output.",
  },
  {
    id: "GR-03",
    name: "0% LLM Math & Numeric Grounding",
    mechanism:
      "Toàn bộ số tiền VND và ngày SLA khóa cứng theo kết quả số nguyên của Python Engine; LLM không thể ghi đè bất kỳ trường tiền tệ hay mã ưu tiên nào.",
  },
  {
    id: "GR-04",
    name: "Citation Grounding & Evidence-or-Abstain (BR-02)",
    mechanism:
      "Chỉ giữ lại các mã chứng từ tồn tại thật trong hồ sơ đơn hàng; nếu rỗng hoặc `confidence < 0.5` tự động chuyển sang `ABSTAIN_MISSING_EVIDENCE`.",
  },
  {
    id: "GR-05",
    name: "Read-Only Action Sandbox & Maker-Checker (BR-01 / BR-03)",
    mechanism:
      "8 tool chỉ đọc, 0 tool ghi; mọi đề xuất xuất ra ở trạng thái chờ con người duyệt (bắt buộc 2 cấp độc lập với P0, sửa sổ, hoặc > 1.000.000 VND).",
  },
];

export interface RoleMeta {
  role: "merchant_accountant" | "merchant_owner" | "bank_rm" | "ops_auditor";
  label_vi: string;
  label_en: string;
  actor_name: string;
  default_merchant_id: string;
  portal: string;
  scope_desc_vi: string;
  scope_desc_en: string;
  permissions: {
    can_view_portfolio: boolean;
    can_investigate: boolean;
    can_propose: boolean;
    can_approve_l1: boolean;
    can_approve_l2: boolean;
    can_close_case: boolean;
    can_toggle_consent: boolean;
    can_upload: boolean;
  };
}

export const ROLE_CATALOG: RoleMeta[] = [
  {
    role: "merchant_accountant",
    label_vi: "Kế toán cửa hàng",
    label_en: "Merchant Accountant",
    actor_name: "Nguyễn Lan Anh (Kế toán)",
    default_merchant_id: "MCH-018",
    portal: "merchant",
    scope_desc_vi:
      "Đối soát dòng tiền, chạy AI Agent điều tra chứng từ, nạp CSV/Excel và duyệt bước 1 (Maker).",
    scope_desc_en:
      "Reconcile orders, run 8-tool AI investigation, upload batches, and sign Maker Step 1.",
    permissions: {
      can_view_portfolio: false,
      can_investigate: true,
      can_propose: true,
      can_approve_l1: true,
      can_approve_l2: false,
      can_close_case: true,
      can_toggle_consent: false,
      can_upload: true,
    },
  },
  {
    role: "merchant_owner",
    label_vi: "Chủ cửa hàng",
    label_en: "Merchant Owner",
    actor_name: "Trần Minh Quân (Chủ cửa hàng)",
    default_merchant_id: "MCH-018",
    portal: "merchant",
    scope_desc_vi:
      "Duyệt độc lập bước 2 (Checker) và độc quyền cấp/thu hồi Consent chia sẻ doanh thu vay SME.",
    scope_desc_en:
      "Independent Checker Step 2 sign-off and exclusive SME Lending Consent control.",
    permissions: {
      can_view_portfolio: false,
      can_investigate: true,
      can_propose: true,
      can_approve_l1: true,
      can_approve_l2: true,
      can_close_case: true,
      can_toggle_consent: true,
      can_upload: true,
    },
  },
  {
    role: "bank_rm",
    label_vi: "Chuyên viên QHKH VPBank",
    label_en: "VPBank Relationship Manager",
    actor_name: "Lê Hoàng Nam (VPBank RM)",
    default_merchant_id: "MCH-018",
    portal: "bank_rm",
    scope_desc_vi:
      "Giám sát danh mục 40 cửa hàng, tư vấn giải pháp VPBank, theo dõi AML và xem doanh thu vay khi có Consent.",
    scope_desc_en:
      "Monitor 40-merchant portfolio, VPBank product fit, AML signals, and consented SME revenue.",
    permissions: {
      can_view_portfolio: true,
      can_investigate: false,
      can_propose: false,
      can_approve_l1: false,
      can_approve_l2: false,
      can_close_case: false,
      can_toggle_consent: false,
      can_upload: false,
    },
  },
  {
    role: "ops_auditor",
    label_vi: "Kiểm toán & Vận hành",
    label_en: "Internal Ops Auditor",
    actor_name: "Phạm Thu Hà (Kiểm toán nội bộ)",
    default_merchant_id: "MCH-018",
    portal: "audit",
    scope_desc_vi:
      "Thanh tra nhật ký bất biến, gói chứng từ gốc, vết gọi tool của Agent và tuân thủ Maker-Checker.",
    scope_desc_en:
      "Inspect immutable audit ledger, evidence packs, tool-call traces, and Maker-Checker compliance.",
    permissions: {
      can_view_portfolio: true,
      can_investigate: true,
      can_propose: false,
      can_approve_l1: false,
      can_approve_l2: false,
      can_close_case: false,
      can_toggle_consent: false,
      can_upload: false,
    },
  },
];

export const ROLE_BY_KEY: Record<string, RoleMeta> = Object.fromEntries(
  ROLE_CATALOG.map((r) => [r.role, r]),
);

export const GOLDEN_SANDBOX_ORDERS = [
  {
    order_id: "ORD-00047",
    merchant_id: "MCH-018",
    label_vi: "COD quá hạn 78 ngày (P1)",
    label_en: "COD 78d Overdue (P1)",
    scenario: "COD_NOT_REMITTED",
  },
  {
    order_id: "ORD-00373",
    merchant_id: "MCH-011",
    label_vi: "Thu trùng 2 lần VNPAY (P0 · 2 cấp)",
    label_en: "Duplicate VNPAY Capture (P0 · 2L)",
    scenario: "DUPLICATE_CAPTURE",
  },
  {
    order_id: "ORD-02186",
    merchant_id: "MCH-018",
    label_vi: "Sau 17:00 Cut-off · Chờ về (P4)",
    label_en: "After 17:00 Cut-off · Wait (P4)",
    scenario: "IN_TRANSIT",
  },
  {
    order_id: "ORD-01267",
    merchant_id: "MCH-033",
    label_vi: "Thu vượt phí hợp đồng (P2)",
    label_en: "Fee Overcharge vs Contract (P2)",
    scenario: "FEE_OVERCHARGE",
  },
  {
    order_id: "ORD-00315",
    merchant_id: "MCH-018",
    label_vi: "Tiền đã về, lệch sổ phụ AR (P3)",
    label_en: "Bank Settled, Open AR Subledger (P3)",
    scenario: "FEE_NOT_ACCRUED",
  },
];

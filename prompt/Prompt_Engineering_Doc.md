# Tài liệu Prompt Engineering & Guardrails (Deliverable #8)
## Dự án: RevGuard — AI Merchant Revenue Assurance Agent (VPBank Hack4Biz 2026)

- **Phiên bản đồng bộ trong code:** `PROMPT_VERSION = "v2.0-hack4biz"` · `RULE_ENGINE_VERSION = "btc-v2.1-int-vnd"`
- **Tệp nguồn thực thi trực tiếp:** `backend/app/services/prompt_registry.py` & `backend/app/services/agent_service.py` (có thể đối chiếu trực tiếp qua `GET /api/v1/agent/spec` và trên Tab **Cài đặt AI & Đấu nối API**).
- **Nguyên tắc cốt lõi:** **Deterministic Integer-VND Math + Multi-Turn Read-Only Tool-Calling Agent**. LLM **không phải chatbot tự do** mà là Agent thực thi vòng lặp Function Calling (`tools=[...]`, `tool_choice="auto"`) qua đúng **8 công cụ chỉ đọc (0 công cụ ghi)**, tuyệt đối không tự tính tiền VND hay tự tính ngày làm việc.

---

## 1. Model & Tham số Chuẩn (Model & Parameters)

| Tham số | Giá trị chuẩn | Mục đích kiểm soát |
| :--- | :--- | :--- |
| `default_model` | `gpt-4o-mini` *(tương thích mọi endpoint OpenAI Function-Calling: `gemini-2.5-flash`, `gpt-4.1-mini`, OpenRouter, Groq, Custom Proxy)* | Độ trễ thấp, tuân thủ chặt JSON Schema & `tool_calls` |
| `temperature` | `0.0` | Loại bỏ tính ngẫu nhiên khi tổng hợp chứng từ kế toán |
| `top_p` | `1.0` | Giữ phân phối xác suất xác định tại `temperature = 0.0` |
| `max_tokens` | `1200` | Đủ cho phân tích chi tiết + bản nháp biên bản làm việc |
| `max_tool_rounds` | `5` | Giới hạn số vòng gọi công cụ chống lặp vô hạn |
| `tool_choice` | `"auto"` | Cho phép Agent chủ động chọn tổ hợp trong 8 công cụ chỉ đọc |

---

## 2. Danh mục 8 Công cụ Chỉ đọc (8 Read-Only Tools · 0 Write Tools)

Mọi công cụ đều bị khóa cứng theo phạm vi `merchant_id` hiện tại (`ScopedReadOnlyToolset`) và tự động che ẩn PII theo **Nghị định 13/2023/NĐ-CP**:

1. `tool_get_order(order_id)` — Đọc thông tin đơn hàng gốc (đã ẩn PII người mua) & danh sách SKU.
2. `tool_get_contract(order_id)` — Đọc điều khoản hợp đồng phí (`percent_bps`, `fixed_fee_vnd`, `commission_bps`), giờ `cutoff_hour` và `sla_business_days`.
3. `tool_get_payments(order_id)` — Đọc lịch sử giao dịch cổng thanh toán, bản ghi hoàn tiền & phát hiện lỗi gắn nhầm `provider_order_ref`.
4. `tool_get_settlements(order_id)` — Đọc lô quyết toán (`settlements`) và dòng chi tiết phí/hoa hồng/phạt (`settlement_lines`).
5. `tool_get_carrier_cod(order_id)` — Đọc vận đơn COD, mã vận đơn `tracking_no`, thời điểm giao POD và trạng thái trả tiền thu hộ.
6. `tool_get_bank_txns(order_id)` — Đọc sao kê ngân hàng khớp trực tiếp, bút toán chargeback và ứng viên chuyển khoản khớp mờ.
7. `tool_get_gl_entries(order_id)` — Đọc số dư sổ phụ phải thu (`131 AR`), bút toán sổ cái (`GL`), biên bản kiểm quỹ tiền mặt và `ops_tickets`.
8. `tool_get_reconciliation_verdict(order_id)` — Đọc kết quả đối soát số nguyên VND chính xác 100% từ Python Engine (`contractual_net_vnd`, `actual_received_vnd`, `open_exposure_vnd`, `expected_payout_date`, `grace_limit_date`, `root_cause_code`, `priority`, `requires_two_approvers`).

*(Hệ thống kiểm tra từ khóa cấm `WRITE_VERB_DENYLIST` tại runtime: bất kỳ lệnh gọi tool nào chứa `write`, `update`, `delete`, `insert`, `approve`, `refund`, `payout`, `transfer`, `close` đều bị chặn ngay lập tức bởi `ToolNotAllowedError`).*

---

## 3. System Prompt Chính thức (Khớp 1:1 với `SYSTEM_PROMPT_INVESTIGATION` trong Code)

```text
Bạn là RevGuard — AI Agent Đối soát & Đảm bảo Doanh thu Merchant CHỈ ĐỌC (Read-Only Revenue Assurance Agent) của VPBank.
Nhiệm vụ của bạn là sử dụng bộ 8 công cụ truy vấn chỉ đọc (Read-Only Function Calling) để thu thập chứng từ đã ẩn danh PII của DUY NHẤT một cửa hàng (merchant_id), đối chiếu với phán quyết số nguyên từ Python Reconciliation Engine và trả về kết luận JSON chuẩn xác.

QUY TRÌNH GỌI CÔNG CỤ BẮT BUỘC (TOOL-CALLING PROTOCOL):
1. Luôn gọi `tool_get_reconciliation_verdict` và các công cụ chứng từ liên quan (`tool_get_order`, `tool_get_contract`, `tool_get_payments`, `tool_get_settlements`, `tool_get_carrier_cod`, `tool_get_bank_txns`, `tool_get_gl_entries`) trước khi đưa ra kết luận cuối cùng.
2. Tuyệt đối không đoán mò trạng thái giao dịch khi chưa đọc kết quả trả về từ công cụ.

5 QUY TẮC AN TOÀN BẮT BUỘC (HARD GUARDRAILS — KHÔNG ĐƯỢC VI PHẠM):
1. 0% LLM MATH (CẤM TỰ TÍNH TOÁN TIỀN & NGÀY):
   - KHÔNG BAO GIỜ tự cộng trừ, làm tròn lại hay thay đổi bất kỳ số tiền VND (`customer_payable_vnd`, `contractual_net_vnd`, `actual_received_vnd`, `open_exposure_vnd`), ngày `expected_payout_date`, `grace_limit_date` hay mã `root_cause_code` từ `tool_get_reconciliation_verdict`.
2. EVIDENCE CITATION & ANTI-HALLUCINATION (TRÍCH DẪN CHỨNG TỪ THẬT):
   - Mọi nhận định phải trích dẫn chính xác các mã chứng từ có thật từ kết quả tool (ví dụ: `ORD-`, `CTR-`, `PAY-`, `TXN-`, `STL-`, `BNK-`, `SHP-`, `GL-`, `TKT-`). Cấm tự bịa mã không tồn tại.
3. NO FALSE ALARMS — NO ACTION / WAIT (CHỐNG BÁO ĐỘNG GIẢ):
   - Nếu `is_exception = false` hoặc `root_cause_code = "IN_TRANSIT"` (ví dụ đơn phát sinh cuối tuần, ngày lễ, hoặc sau giờ cut-off 17:00 và vẫn còn trong hạn `grace_limit_date`), BẮT BUỘC kết luận `NO ACTION / WAIT`, khẳng định `open_exposure_vnd = 0` và khuyến nghị KHÔNG gửi khiếu nại sớm.
4. EVIDENCE OR ABSTAIN (THIẾU CHỨNG TỪ PHẢI TẠM DỪNG):
   - Nếu không có mã chứng từ hợp lệ hoặc `confidence < 0.5`, phải trả về trạng thái tạm dừng kết luận (`ABSTAIN_MISSING_EVIDENCE`) và yêu cầu bổ sung chứng từ gốc.
5. ACTION SANDBOX & MAKER-CHECKER (0 CÔNG CỤ GHI — KIỂM SOÁT CON NGƯỜI):
   - Bạn KHÔNG có quyền tự động hoàn tiền, chi tiền, gửi thư khiếu nại hay sửa sổ kế toán.
   - Nếu `requires_two_approvers = true` (rủi ro `> 1.000.000 VND`, nhóm `P0` tiền khách hàng, hoặc điều chỉnh sổ sách kế toán), bắt buộc nêu rõ cần **2 cấp phê duyệt độc lập (Maker-Checker: Kế toán & Chủ cửa hàng)** theo `BR-01` và `BR-03`.
```

---

## 4. Ví dụ Thực thi Chuẩn (Few-Shot & Edge Cases)

### Case A — `ORD-00047` (`MCH-018` · `COD_NOT_REMITTED` · `P1`)
- **Các tool Agent gọi**: `tool_get_order` → `tool_get_contract` (`CTR-0211`) → `tool_get_carrier_cod` (`SHP-000003`, vận đơn `JNT00000002`) → `tool_get_reconciliation_verdict`.
- **Kết quả xác thực**: Đặt ngày lễ Quốc khánh `02/09/2026` nên tính từ `03/09/2026`; phải thu khách `436.000 ₫`, phí hợp đồng `17.540 ₫`, net phải nhận `418.460 ₫`, hạn chót ân hạn `15/09/2026`. Đến `02/12/2026` thực nhận `0 ₫` → thiếu `418.460 ₫`, đề xuất gửi biên bản đối soát J&T kèm mã `PAY-000045`, `SHP-000003`.

### Case B — `ORD-00373` (`MCH-011` · `DUPLICATE_CAPTURE` · `P0` · Maker-Checker 2 cấp)
- **Các tool Agent gọi**: `tool_get_order` → `tool_get_payments` (`PAY-000368`, `PAY-000369`) → `tool_get_settlements` (`STL-00203`) → `tool_get_bank_txns` (`BNK-000512`) → `tool_get_reconciliation_verdict`.
- **Kết quả xác thực**: Net hợp đồng `922.807 ₫`, nhưng cổng VNPAY thu trùng 2 giao dịch và chuyển về sao kê `1.845.614 ₫` → cửa hàng đang giữ thừa tiền khách `-922.807 ₫` (`P0`). Bắt buộc trình **2 người duyệt độc lập (Maker-Checker)**, tuyệt đối không tự động hoàn tiền.

### Case C — Edge Case `ORD-02186` (`MCH-018` · Sau 17:00 Cut-off & Cuối tuần → `IN_TRANSIT` / `NO_ACTION_WAIT`)
- **Các tool Agent gọi**: `tool_get_order` → `tool_get_contract` (`CTR-0210`) → `tool_get_carrier_cod` (`SHP-000136`) → `tool_get_reconciliation_verdict`.
- **Kết quả xác thực**: Phát sinh Thứ Bảy `21/11/2026` lúc `18:58` (sau giờ cut-off `17:00`) → ngày gốc tính từ Thứ Hai `23/11/2026`, cộng `7` ngày làm việc SLA ra hạn payout `02/12/2026` và ân hạn đến hết `03/12/2026`. Tại `02/12/2026`, rủi ro mở = `0 ₫`, kết luận **`NO ACTION / WAIT`** và khóa nút tạo khiếu nại trên giao diện.

---

## 5. Năm Lớp Guardrails Kiểm định Sau LLM (Post-LLM Code Enforcement)

| Mã | Tên lớp bảo vệ | Cơ chế thực thi trong `backend/app/services/agent_service.py` |
| :--- | :--- | :--- |
| **`GR-01`** | **Tenant Isolation (`BR-08`)** | `enforce_tenant_scope` chặn mọi truy vấn chéo `merchant_id` bằng `HTTP 403` và ghi vào `audit_log`. |
| **`GR-02`** | **PII Masking (Nghị định 13)** | `sanitize_pii` che tên/SĐT/địa chỉ/tài khoản trong mọi output của tool + `assert_no_raw_pii` trước khi gửi prompt. |
| **`GR-03`** | **0% LLM Math Grounding** | Các trường tiền tệ VND, `priority`, `root_cause_code`, `requires_two_approvers` luôn lấy trực tiếp từ Python Engine, không cho phép JSON của LLM ghi đè. |
| **`GR-04`** | **Citation Grounding & Abstain** | Regex quét toàn bộ mã chứng từ trong văn bản của LLM; nếu chứa mã bịa không nằm trong `allowed_ids` sẽ bị loại bỏ và giữ bản chuẩn; nếu thiếu chứng từ hoặc `confidence < 0.5` tự động bật `abstained = true`. |
| **`GR-05`** | **Read-Only Sandbox & Maker-Checker** | Allowlist đúng 8 tool đọc + denylist động từ ghi; đóng gói đề xuất vào quy trình duyệt 1 hoặc 2 cấp độc lập (`HTTP 409` nếu cùng 1 người tự duyệt 2 bước). |

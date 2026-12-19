# Đặc tả Wireframe & Luồng Màn hình (`WIREFRAMES.md`)

Tài liệu thiết kế khung dây (Wireframe) cho toàn bộ **6 phân hệ chính + 1 ngăn kéo điều tra Agent Tool-Calling** của hệ thống **RevGuard** (đồng bộ Deliverable #5 & #8 của cuộc thi VPBank Hack4Biz 2026).

> **Nguyên tắc bố cục xuyên suốt**: Tuân thủ kỷ luật **Flat Banking Ledger** — không bọc từng chỉ số vào các hộp card rời rạc; sử dụng dải tóm tắt phẳng chia vạch `1px`, bảng dữ liệu toàn chiều rộng số tiền căn phải `tabular-nums`, và ngăn kéo trượt `<dialog>` giữ nguyên ngữ cảnh bảng phía sau.

---

## 1. Khung Ứng dụng Chung (`WorkspaceShell`)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [Logo RevGuard]  Cửa hàng: [MCH-018 Organic Góc Bếp v]   Vai trò: [Kế toán v] [Agent: Live API] [VI] │ 56px
├──────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ [1. Sổ cái Đối soát] [2. Phê duyệt 2 cấp (3)] [3. Cổng VPBank RM] [4. Consent & Kiểm toán]           │ 42px
│ [5. Nạp CSV/Excel]   [6. Cài đặt AI & Đấu nối API]                                                   │
├──────────────────────────────────────────────────────────────────────────────────────────────────────┤
│                                      VÙNG LÀM VIỆC CHÍNH (100% WIDTH)                                │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Màn hình 1 — Sổ cái Đối soát Merchant (`Reconciliation Ledger`)

```text
┌─────────────────────────┬──────────────────────────┬──────────────────────────┬──────────────────────┐
│ TỔNG ĐƠN ĐỐI SOÁT       │ RỦI RO MỞ CẦN THU HỒI    │ TRONG HẠN SLA / CUT-OFF  │ TỶ LỆ KHỚP & CHUẨN   │
│ 59 đơn · GMV 29.840.000₫│ 3.142.800 ₫ (8 ngoại lệ) │ 0 ₫ rủi ro (P4 chờ về)   │ 86,44% · T+2 50/50   │
└─────────────────────────┴──────────────────────────┴──────────────────────────┴──────────────────────┘
  Tình huống mẫu chấm nhanh: [ORD-00047 COD 72d] [ORD-00373 P0 Thu trùng] [ORD-02186 Sau 17h Cut-off]
                             [ORD-01267 Phí thẻ] [ORD-00315 Lệch sổ AR]
  Bộ lọc: [Tìm mã đơn / vận đơn...     ] [Ưu tiên: Tất cả v] [Nguyên nhân: 22 mã v] [Kênh: 6 nhóm v]
┌────────────┬──────────────┬─────────────────┬──────────────┬──────────────┬──────────────┬───────────┐
│ MÃ ĐƠN     │ KÊNH / ĐỐI TÁC│ PHÂN LOẠI & P   │ PHẢI NHẬN    │ THỰC NHẬN    │ CHÊNH LỆCH   │ THAO TÁC  │
├────────────┼──────────────┼─────────────────┼──────────────┼──────────────┼──────────────┼───────────┤
│ ORD-00047  │ COD · JNT    │ [P1] Quá hạn COD│    418.460 ₫ │          0 ₫ │   +418.460 ₫ │ [Điều tra]│
│ ORD-02186  │ COD · GHTK   │ [P4] Trong hạn  │    120.990 ₫ │          0 ₫ │          0 ₫ │ [Điều tra]│
└────────────┴──────────────┴─────────────────┴──────────────┴──────────────┴──────────────┴───────────┘
```

---

## 3. Ngăn kéo Trượt `<dialog>` — Điều tra Chứng từ & Vết Agent Tool-Calling

```text
                                      ┌────────────────────────────────────────────────────────────────┐
                                      │ ĐƠN ORD-00047 · MCH-018 Organic Góc Bếp              [Đóng X]  │
                                      ├────────────────────────────────────────────────────────────────┤
                                      │ [P1 · Quá hạn nộp COD]  Hợp đồng: CTR-0211 · Hạn chót 15/09    │
                                      │                                                                │
                                      │ HỢP ĐỒNG PHẢI NHẬN │ THỰC NHẬN SAO KÊ │ RỦI RO MỞ (SỐ NGUYÊN)  │
                                      │          418.460 ₫ │              0 ₫ │             +418.460 ₫ │
                                      ├────────────────────────────────────────────────────────────────┤
                                      │ DÒNG TIỀN 5 CHẶNG: [1.Bán] -> [2.Thu COD] -> [3.Chưa trả!] ... │
                                      ├────────────────────────────────────────────────────────────────┤
                                      │ AI AGENT TOOL-CALLING (8 Read-Only Tools · 0 Write Tools)      │
                                      │ Câu hỏi phụ (tùy chọn): [Soạn thư đòi J&T... ] [Chạy Điều tra] │
                                      │ Mode: [LIVE TOOL-CALLING · gpt-4o-mini · 4 vòng tool · 620ms]  │
                                      │  ▸ Turn 1: tool_get_order({"order_id":"ORD-00047"}) -> PII OK  │
                                      │  ▸ Turn 2: tool_get_contract({"order_id":"ORD-00047"}) -> CTR  │
                                      │  ▸ Turn 3: tool_get_carrier_cod({"order_id":"ORD-00047"})      │
                                      │  ▸ Turn 4: tool_get_reconciliation_verdict(...) -> 418.460 ₫   │
                                      │ Kết luận & Đề xuất (đã kiểm chứng Numeric & Citation Guard):   │
                                      │ "Đơn ORD-00047 đặt 02/09 (lễ Quốc khánh -> tính từ 03/09)..."  │
                                      ├────────────────────────────────────────────────────────────────┤
                                      │ [Tạo Đề xuất Maker-Checker]  [Tải Evidence Pack JSON]          │
                                      │ (Lưu ý: Tự động khóa nút Tạo đề xuất nếu đơn thuộc nhóm P4!)   │
                                      └────────────────────────────────────────────────────────────────┘
```

---

## 4. Màn hình 2 — Hàng đợi Phê duyệt 2 Cấp (`Maker-Checker Queue`)

- Hiển thị bảng hồ sơ theo trạng thái: `PENDING` (Chờ bước 1 - Kế toán) → `AWAITING_SECOND_APPROVER` (Chờ bước 2 độc lập - Chủ cửa hàng) → `APPROVED` (Chờ nhập mã chứng từ `proof_ref`) → `CLOSED` / `REJECTED`.
- Nếu người đã duyệt Bước 1 cố bấm duyệt Bước 2: hiển thị thông báo chặn **`HTTP 409 Conflict — Vi phạm nguyên tắc Maker-Checker`** ngay trên dòng hồ sơ và ghi vào Nhật ký Kiểm toán.

---

## 5. Màn hình 3 & 4 — Cổng VPBank RM (`40 Merchants Portfolio`) & Quản trị (`Consent & Audit`)

- **Cổng VPBank RM**: Bảng toàn cảnh 40 cửa hàng (`2.400` đơn), bộ gợi ý **Market-First & VPBank Product Fit** (`MerchantQR`, `SmartPOS`, `SoftPOS`, `EcomPay`, `Tài khoản NEOBiz tách dòng tiền`), danh sách 29 cảnh báo AML, và cột **Doanh thu xác thực vay SME** (`Đã khóa` mặc định; chặn `403` nếu RM tự mở).
- **Quản trị Consent & Audit**: Công tắc bật/tắt `SME_LENDING_VERIFIED_REVENUE` dành riêng cho `Chủ cửa hàng`, nút bấm kiểm thử trực tiếp **Truy cập chéo cửa hàng khác (`HTTP 403`)**, và sổ cái `audit_log` bất biến.

---

## 6. Màn hình 5 & 6 — Nạp File (`Batch Ingest`) & Cài đặt AI Agent / Đấu nối API (Câu 8)

```text
┌───────────────────────────────────────────────────┬──────────────────────────────────────────────────┐
│ CẤU HÌNH ĐẤU NỐI CUSTOM LLM API (TOOL-CALLING)    │ THANH TRA SYSTEM PROMPT & 8 TOOLS (CÂU 8 BTC)    │
│                                                   │                                                  │
│ Nhà cung cấp: [OpenAI / Gemini / OpenRouter / Tùy]│ Phiên bản Prompt: v2.0-hack4biz (Khớp tài liệu)  │
│ Base URL:     [https://api.openai.com/v1        ] │ Read-Only Tools:  8 công cụ · Write Tools: 0     │
│ API Key:      [•••••••••••••••••••••••••] [Hiện]  │ Guardrails:       5 lớp (0% LLM Math · Nghị định │
│ Model ID:     [gpt-4o-mini                      ] │                   13 PII · Citation · Abstain)   │
│ Temperature:  [0.0]   Max Tool Rounds: [5]        │ ┌──────────────────────────────────────────────┐ │
│                                                   │ │ Bạn là RevGuard — AI Agent Đối soát Doanh    │ │
│ [Lưu cấu hình phiên] [Test Kết nối & Tool-Call]   │ │ thu CHỈ ĐỌC của VPBank...                    │ │
│ Trạng thái: [OK · Model gọi thành công tool_calls]│ └──────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────┴──────────────────────────────────────────────────┘
```

# Đặc tả Wireframe & Luồng Màn hình (`WIREFRAMES.md`)

Tài liệu khung dây (Wireframe) cho toàn bộ **5 phân hệ trên thanh điều hướng trái + Luồng đối soát 4 bước từ màn hình trắng + Ngăn kéo chi tiết 5 chặng dòng tiền** của **RevGuard** (đồng bộ Deliverable #5 & #8 — VPBank Hack4Biz 2026).

> **Nguyên tắc bố cục xuyên suốt**: Tuân thủ kỷ luật **Flat Banking Ledger** (`frontend/DESIGN.md`) — thanh điều hướng trái cố định, dải tổng hợp phẳng chia vạch `1px`, bảng số tiền căn phải `tabular-nums`, dữ liệu nạp giữ nguyên xuyên suốt khi chuyển tab (`WorkbenchProvider`), và giao diện tiếng Việt tự nhiên cho kế toán & chủ hộ kinh doanh.

---

## 1. Khung Ứng dụng Chung (`WorkspaceShell` — 5 Mục Điều hướng)

```text
┌───────────────────────────┬─────────────────────────────────────────────────────────────────────────────┐
│ [Logo RevGuard VPBank SME]│ TIÊU ĐỀ TRANG · [MCH-018 Organic Góc Bếp] [TPBank ****9514] [Chốt 02/12]   │
│                           ├─────────────────────────────────────────────────────────────────────────────┤
│ Cửa hàng: [MCH-018     v] │                                                                             │
│ Vai trò:  [Kế toán     v] │                                                                             │
│                           │                                                                             │
│ ▸ 1. Đối soát (/)         │                     VÙNG LÀM VIỆC CHÍNH (100% WIDTH)                        │
│   2. Duyệt xử lý (/app..) │                                                                             │
│   3. Quản lý cửa hàng     │                                                                             │
│   4. Chia sẻ & Lịch sử    │                                                                             │
│   5. Cài đặt AI [● Live]  │                                                                             │
│                           │                                                                             │
│ [NL] Nguyễn Lan Anh  VI ◐ │                                                                             │
└───────────────────────────┴─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Màn hình 1 — Đối soát 4 Bước từ Màn hình Trắng (`/`)

### Trạng thái khởi đầu (Bước 1 — Chưa có dữ liệu)

```text
┌───────────────────┬─────────────────────┬──────────────────────┬───────────────────────┐
│ (1) Tải bảng kê   │ (2) Tính tiền &     │ (3) Trợ lý AI        │ (4) Người duyệt &     │
│     Đang chờ tệp  │     soát lệch       │     kiểm tra 8 nguồn │     lưu sổ (1–2 cấp)  │
└───────────────────┴─────────────────────┴──────────────────────┴───────────────────────┘
  [Trợ lý AI sẵn sàng (● Trực tiếp · deepseek-v4.1-flash) — Chỉ xem hồ sơ, không tự sửa]
┌───────────────────┬─────────────────────┬──────────────────────┬───────────────────────┐
│ SỐ ĐƠN TRONG PHIÊN│ ĐÁNG RA NHẬN        │ THỰC NHẬN SAO KÊ     │ TIỀN ĐANG CHÊNH LỆCH  │
│ 0                 │ 0 ₫                 │ 0 ₫                  │ 0 ₫                   │
└───────────────────┴─────────────────────┴──────────────────────┴───────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────────────┐
│            Chưa có đơn hàng nào — Tải thư mục dữ liệu BTC hoặc file Excel              │
│   [Chọn thư mục dữ liệu BTC]   [Chọn file Excel / CSV / SQLite]   [Tải Excel mẫu]     │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### Sau khi nạp thư mục BTC & chạy Bước 2 → Bước 3 → Bước 4

```text
  Bước 2 · BTC-XXXXXXXX  Bộ dữ liệu BTC (40 cửa hàng · 2.400 đơn)  [Nạp thư mục khác]
  Ví dụ nhanh: [ORD-00047 · Trễ tiền thu hộ] [ORD-00373 · Thu trùng · MCH-011]
               [ORD-02186 · Sau 17h · Đang chờ] [ORD-01267 · Vượt phí · MCH-033] [ORD-00315 · Lệch sổ]
  Bộ lọc: [Tìm mã đơn / vận đơn...]  [Tất cả mức độ v]  [Tất cả kênh bán v]  [✓ Chỉ hiện đơn lệch]
┌────────────┬───────────────┬───────────────────────┬───────────┬───────────┬──────────┬─────────────────┐
│ MÃ ĐƠN     │ KÊNH & NGÀY   │ TÌNH TRẠNG            │ ĐÁNG NHẬN │ THỰC NHẬN │ CHÊNH    │ BƯỚC 3: AI      │
├────────────┼───────────────┼───────────────────────┼───────────┼───────────┼──────────┼─────────────────┤
│ ORD-00047  │ JNT · COD     │ [Ưu tiên cao · Trễ]   │ 418.460 ₫ │       0 ₫ │+418.460₫ │ [Nhờ AI kiểm]   │
│ ORD-02186  │ GHTK · COD    │ [Ổn định · Đang chờ]  │ 120.990 ₫ │       0 ₫ │       0₫ │ [Xem lý do chờ] │
└────────────┴───────────────┴───────────────────────┴───────────┴───────────┴──────────┴─────────────────┘

  BƯỚC 3 (HIỂN THỊ NGAY BÊN DƯỚI): TRỢ LÝ AI KIỂM TRA 8 NGUỒN CHỨNG TỪ (0 QUYỀN GHI)
┌───────────────────────────────────────────┬────────────────────────────────────────────┐
│ Các hồ sơ AI vừa mở ra đối chiếu (8 mục)  │ Kết luận đối chiếu & Bước 4                │
│  ▸ 1. Xem hồ sơ đơn hàng          ✓ Đã xem│  • Tóm tắt + Giải thích (số nguyên VND)    │
│  ▸ 2. Tra biểu phí hợp đồng       ✓ Đã xem│  • Gợi ý xử lý + [Bộ phận phụ trách]       │
│  ▸ 3..8 (Click mở chi tiết JSON khi cần)  │  • Mẫu thư đối tác (chưa tự gửi) [Sao chép]│
│                                           │  • [Bước 4: Gửi người duyệt (1 hoặc 2 cấp)]│
│                                           │    (Tự khóa nút nếu đơn P4 còn trong hạn)  │
└───────────────────────────────────────────┴────────────────────────────────────────────┘

  PHÂN TÍCH CỬA HÀNG (3 TAB CUỐI BƯỚC 2):
  [Gợi ý dịch vụ VPBank (Market-First)]  [Theo 6 kênh bán]  [Ngoài bán hàng & Điều chỉnh kỳ]
```

---

## 3. Ngăn kéo Chi tiết 5 Chặng Dòng tiền (`InvestigationDrawer`)

Khi bấm vào mã đơn (`ORD-...`), ngăn kéo trượt `<dialog>` mở bên phải hiển thị:
- Số tiền đáng ra nhận, thực nhận sao kê, chênh lệch số nguyên VND và ngày hạn thanh toán / ân hạn.
- Dòng thời gian 5 chặng (`Đơn bán` → `Thanh toán` → `Bảng kê chuyển tiền / COD` → `Sao kê ngân hàng` → `Sổ kế toán`).
- Nút chạy lại AI kèm câu hỏi tùy chọn, nút tạo phiếu duyệt (tự khóa với đơn `P4`) và nút **Tải hồ sơ chứng từ JSON** kèm mã toàn vẹn SHA-256.

---

## 4. Màn hình 2 — Duyệt xử lý 1–2 Cấp (`/approvals`)

- Khởi động sạch ở **`0` phiếu chờ duyệt** (không có phiếu mẫu tồn).
- Khi Bước 4 gửi phiếu lên: hỗ trợ chuyển nhanh người ký **Kế toán (Bước 1)** → **Chủ quán (Bước 2 độc lập)** → nhập mã chứng từ đóng hồ sơ (`proof_ref`).
- Tự động chặn **`HTTP 409`** nếu người đã ký Bước 1 cố tự ký Bước 2 trên cùng hồ sơ, đồng thời lưu vết vào lịch sử.

---

## 5. Màn hình 3 & 4 — Quản lý cửa hàng (`/portfolio`) & Chia sẻ & Lịch sử (`/governance`)

- **Quản lý cửa hàng (dành riêng cho Chuyên viên VPBank & Kiểm toán):** Danh mục 40 cửa hàng (2.400 đơn), giao dịch ngoài bán hàng cần lưu ý (AML), cột doanh thu vay vốn khóa mặc định cho tới khi chính Chủ quán bật quyền chia sẻ (chặn `HTTP 403` nếu chuyên viên ngân hàng tự mở).
- **Chia sẻ & Lịch sử:** Công tắc bật/tắt 3 quyền chia sẻ (chỉ Chủ quán được đổi), nút kiểm thử chặn xem dữ liệu quán khác (`BR-08 · HTTP 403`), và bảng lịch sử thao tác tiếng Việt tự nhiên (có mục gập **Xem dữ liệu gốc** cho kiểm toán viên).

---

## 6. Màn hình 5 — Cài đặt AI & Thanh tra Prompt (`/settings`)

- Tự nhận diện API AI đã cấu hình sẵn trên máy chủ (`● Trực tiếp`), đồng thời cho phép người chấm thi nhập khóa riêng (`OpenAI`, `Gemini`, `OpenRouter`, `Groq`, `Custom OpenAI-Compatible`) lưu tạm trên `sessionStorage` và bấm **Kiểm tra kết nối AI** để test thật `tool_calls`.
- Cột phải hiển thị trực tiếp **System Prompt**, **8 công cụ chỉ đọc (0 công cụ ghi)** và **5 lớp chốt chặn an toàn** khớp 1:1 với `prompt/Prompt_Engineering_Doc.md`.

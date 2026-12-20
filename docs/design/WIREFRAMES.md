# Đặc tả Wireframe & Luồng Màn hình (`WIREFRAMES.md`)

Tài liệu khung dây (Wireframe) cho toàn bộ **6 phân hệ trên thanh điều hướng trái + Luồng đối soát 4 bước từ màn hình trắng (có SSE streaming 8 công cụ) + Trang Phân tích & Tư vấn riêng + Ngăn kéo chi tiết 5 chặng dòng tiền** của **RevGuard** (đồng bộ Deliverable #5 & #8 — VPBank Hack4Biz 2026).

> **Nguyên tắc bố cục xuyên suốt**: Tuân thủ kỷ luật **Flat Banking Ledger** (`frontend/DESIGN.md`) — thanh điều hướng trái cố định, dải tổng hợp phẳng chia vạch `1px`, bảng số tiền căn phải `tabular-nums`, dữ liệu nạp giữ nguyên xuyên suốt khi chuyển tab (`WorkbenchProvider`), và giao diện tiếng Việt tự nhiên ít chữ cho kế toán & chủ hộ kinh doanh.

---

## 1. Khung Ứng dụng Chung (`WorkspaceShell` — 6 Mục Điều hướng)

```text
┌───────────────────────────┬─────────────────────────────────────────────────────────────────────────────┐
│ [Logo RevGuard VPBank SME]│ TIÊU ĐỀ TRANG · [MCH-018 Organic Góc Bếp] [TPBank ****9514] [Chốt 02/12]   │
│                           ├─────────────────────────────────────────────────────────────────────────────┤
│ Cửa hàng: [MCH-018     v] │                                                                             │
│ Vai trò:  [Kế toán     v] │                                                                             │
│                           │                                                                             │
│ ▸ 1. Đối soát (/)         │                     VÙNG LÀM VIỆC CHÍNH (100% WIDTH)                        │
│   2. Phân tích & Tư vấn   │                                                                             │
│   3. Duyệt xử lý          │                                                                             │
│   4. Quản lý cửa hàng     │                                                                             │
│   5. Chia sẻ & Lịch sử    │                                                                             │
│   6. Trợ lý AI [● Trực ti]│                                                                             │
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
│     15 tệp / 0 đơn│     soát lệch       │     kiểm tra 8 nguồn │     lưu sổ (1–2 cấp)  │
└───────────────────┴─────────────────────┴──────────────────────┴───────────────────────┘
  [Trợ lý AI đang kết nối trực tiếp (deepseek-v4.1-flash) — chỉ mở hồ sơ, không tự sửa]  [Trợ lý AI]
┌───────────────────┬─────────────────────┬──────────────────────┬───────────────────────┐
│ SỐ ĐƠN TRONG PHIÊN│ ĐÁNG RA NHẬN        │ THỰC NHẬN SAO KÊ     │ TIỀN ĐANG CHÊNH LỆCH  │
│ 0                 │ 0 ₫                 │ 0 ₫                  │ 0 ₫                   │
└───────────────────┴─────────────────────┴──────────────────────┴───────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────────────┐
│            Chưa có đơn hàng nào — Tải thư mục dữ liệu BTC hoặc file Excel              │
│   [Chọn thư mục dữ liệu BTC]   [Chọn file Excel / CSV / SQLite]   [Tải Excel mẫu]     │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### Sau khi nạp thư mục & chạy Bước 2 → Bước 3 (SSE Streaming) → Bước 4

```text
  Bước 2 · BTC-XXXXXXXX  Bộ dữ liệu BTC (40 cửa hàng · 2.400 đơn)  [Phân tích & Tư vấn →] [Xuất CSV] [Nạp thư mục khác]
  Thời gian quá hạn: [0–7 ngày: 0 đơn] [8–30 ngày: 1 đơn · 23.000 ₫] [31–60 ngày: 3 đơn · 1.114.430 ₫] [>60 ngày: 4 đơn · 716.460 ₫]
  Ví dụ nhanh: [ORD-00047 · Trễ tiền thu hộ] [ORD-00373 · Thu trùng · MCH-011]
               [ORD-02186 · Sau 17h · Đang chờ] [ORD-01267 · Vượt phí · MCH-033] [ORD-00315 · Lệch sổ]
  Bộ lọc: [Tìm mã đơn / vận đơn...]  [Tất cả mức độ v]  [Tất cả kênh bán v]  [✓ Chỉ xem đơn lệch]
┌────────────┬───────────────┬───────────────────────┬───────────┬───────────┬──────────┬─────────────────┐
│ MÃ ĐƠN     │ KÊNH & NGÀY   │ TÌNH TRẠNG            │ ĐÁNG NHẬN │ THỰC NHẬN │ CHÊNH    │ BƯỚC 3: AI      │
├────────────┼───────────────┼───────────────────────┼───────────┼───────────┼──────────┼─────────────────┤
│ ORD-00047  │ JNT · COD     │ [Ưu tiên cao · Trễ]   │ 418.460 ₫ │       0 ₫ │+418.460₫ │ [Nhờ AI kiểm]   │
│ ORD-02186  │ GHTK · COD    │ [Ổn định · Đang chờ]  │ 120.990 ₫ │       0 ₫ │       0₫ │ [Xem lý do chờ] │
└────────────┴───────────────┴───────────────────────┴───────────┴───────────┴──────────┴─────────────────┘

  BƯỚC 3 (SSE STREAMING TRỰC TIẾP): 6 CHỐT AN TOÀN [GR-01..GR-06 · Đạt / Đã tự chặn] + Ô HỎI THÊM TRỢ LÝ AI
  [Cảnh báo hạn phản hồi Chargeback 14 ngày & chứng từ bắt buộc — tự hiện với đơn CHARGEBACK]
┌───────────────────────────────────────────┬────────────────────────────────────────────┐
│ Các hồ sơ AI vừa mở ra đối chiếu (8 mục)  │ Kết luận đối chiếu & Bước 4                │
│  ▸ 1. Xem hồ sơ đơn hàng          ✓ Đã xem│  • Tóm tắt + Giải thích (số nguyên VND)    │
│  ▸ 2. Tra biểu phí hợp đồng       ✓ Đã xem│  • Gợi ý xử lý + [Bộ phận phụ trách]       │
│  ▸ 3..8 (Hiện live từng bước qua SSE)     │  • Mẫu thư đối tác (chưa tự gửi) [Sao chép]│
│                                           │  • [Bước 4: Gửi người duyệt] (<100ms)      │
│                                           │    (Tự khóa nút nếu đơn P4 còn trong hạn)  │
└───────────────────────────────────────────┴────────────────────────────────────────────┘
```

---

## 3. Màn hình 2 — Phân tích & Tư vấn (`/insights`)

```text
  Phân tích kênh & Tư vấn VPBank · [Organic Góc Bếp]                              [← Về Đối soát]
┌───────────────────┬─────────────────────┬──────────────────────┬───────────────────────┐
│ TỶ LỆ KHỚP        │ PHÍ THỰC TẾ TB      │ TỐC ĐỘ TIỀN VỀ       │ TIỀN ĐANG LỆCH        │
│ 86.44%            │ 1.89%               │ 2.7 ngày             │ 1.853.890 ₫           │
└───────────────────┴─────────────────────┴──────────────────────┴───────────────────────┘
  [Gợi ý dịch vụ VPBank (4)]  [Theo 6 kênh bán (6)]  [Ngoài bán hàng & Điều chỉnh kỳ (8)]
  ✦ Tư vấn 6 kênh bằng AI                      [Hỏi thêm về kênh bán...]  [Phân tích 6 kênh]
  • Tab 1 (VPBank Fit): Giải pháp + 1 nhãn hành động | Ưu tiên | Phương án thị trường | VPBank gần nhất & Tốt hơn khi:
    (1 dòng lưu ý biểu phí giả định duy nhất ở chân bảng)
  • Tab 2 (6 Kênh): Kênh | Số đơn (Lệch) | Tỷ lệ khớp | Khấu trừ & Phí thực tế | Tốc độ tiền về | Đáng ra nhận | Tiền lệch
  • Tab 3 (Ngoài bán hàng): Tách tiền lãi, phí tài khoản, chủ quán nạp vốn (cảnh báo trộn dòng tiền) & điều chỉnh kỳ.
```

---

## 4. Các Màn hình Còn lại (`/approvals`, `/portfolio`, `/governance`, `/settings`)

- **Ngăn kéo 5 Chặng Dòng tiền (`InvestigationDrawer`):** Hành trình 5 chặng (`Đơn bán` → `Thanh toán` → `Quyết toán/COD` → `Sao kê` → `Sổ AR/GL`), tải gói chứng từ JSON có mã kiểm tra toàn vẹn `SHA-256`.
- **Duyệt xử lý (`/approvals`):** Khởi đầu sạch (`0` phiếu chờ sẵn); duyệt 1 hoặc 2 cấp độc lập (Kế toán Bước 1 → Chủ quán Bước 2, chặn tự duyệt `HTTP 409`, bắt buộc `proof_ref` mới đóng hồ sơ).
- **Quản lý cửa hàng (`/portfolio`):** Danh mục 40 cửa hàng dành cho VPBank RM & Kiểm toán; cột **Doanh thu vay vốn (Roadmap)** mặc định khóa; tab 29 giao dịch ngoài bán hàng cần lưu ý.
- **Chia sẻ & Lịch sử (`/governance`):** Công tắc Consent độc quyền của Chủ cửa hàng (gắn nhãn **`Lộ trình mở rộng (Roadmap)`** cho vay vốn SME), nút thử chặn truy cập chéo (`HTTP 403`), và nhật ký kiểm toán bất biến tiếng Việt tự nhiên.
- **Trợ lý AI (`/settings`):** Chọn nhà cung cấp API (`OpenAI`, `Gemini`, `OpenRouter`, `Groq`, `Custom Proxy`, `Nội bộ`), kiểm tra kết nối & tool-calling trực tiếp, thanh tra `8` công cụ đọc + `2` System Prompts + `6` chốt an toàn `GR-01..GR-06`.

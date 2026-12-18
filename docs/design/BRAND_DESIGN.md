# RevGuard × VPBank — Brand Design System (`BRAND_DESIGN.md`)

Tài liệu quy chuẩn nhận diện thương hiệu và hệ thống Design Tokens chính thức cho ứng dụng **RevGuard — AI Merchant Revenue Assurance Agent** (Đề tài 2 · VPBank Hack4Biz 2026).

---

## 1. Triết lý Thẩm mỹ: VPBank Prosperity Financial Ledger

Thiết kế lấy cảm hứng trực tiếp từ bộ nhận diện **VPBank (Xanh Thịnh Vượng & Đỏ Hoa Thịnh Vượng)** kết hợp phong cách **Sổ cái Tài chính Thụy Sĩ (Swiss Financial Ledger)**:
- **90% Bề mặt Sổ cái Sáng & Phẳng**: Nền giấy sứ pha ngọc nhạt (`#F5F8F6`) và bề mặt bảng trắng tinh khiết (`#FFFFFF`) giúp kế toán đọc hàng trăm dòng đối soát tiền tệ liên tục mà không mỏi mắt.
- **8% Điểm nhấn Xanh Thịnh Vượng VPBank**: Màu nút hành động chính dùng `#007A3D` (đạt tỷ lệ tương phản chữ trắng `5.45:1` chuẩn WCAG AA), kết hợp `#00A859` cho thanh chỉ báo tab đang mở và trạng thái đối soát khớp 100%.
- **2% Điểm nhấn Đỏ Hoa Thịnh Vượng (`#E30613` / `#B91C1C`)**: Chỉ xuất hiện ở biểu tượng Hoa Thịnh Vượng trên Logo và cảnh báo ưu tiên cao nhất `P0` (tiền khách hàng cần hoàn trả trong SLA 24h).
- **Kỷ luật Anti-AI-Slop**: Không dùng thẻ card lồng nhau tràn lan, không viền màu trang trí trên đỉnh card, không tím neon/glow, không icon lấp lánh AI, không viết hoa toàn bộ (`ALL CAPS`) trên các đoạn mô tả dài.

---

## 2. Hệ thống Màu sắc Ngữ nghĩa (Color Scheme)

### 2.1. Bề mặt & Chữ (Light Mode & Dark Mode)

| Token CSS | Vai trò sử dụng | Light Mode (Mặc định) | Dark Mode (`Executive Night`) | Tương phản WCAG |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-canvas` | Nền tổng thể khung làm việc | `#F5F8F6` | `#0A120F` | — |
| `--bg-surface` | Mặt bảng sổ cái, Topbar, Drawer `<dialog>` | `#FFFFFF` | `#111C17` | — |
| `--bg-subtle` | Nền thanh lọc, ô tóm tắt phụ, code trace | `#ECF2EE` | `#182620` | — |
| `--fg-primary` | Chữ chính, số tiền VND trọng tâm | `#0B1F17` | `#ECFDF3` | `16.4:1` (AAA) |
| `--fg-secondary` | Nhãn cột, giải thích nghiệp vụ | `#3F5249` | `#A7BEB2` | `7.8:1` (AAA) |
| `--fg-muted` | Chú thích thời gian, metadata phụ | `#64776E` | `#7A9487` | `4.7:1` (AA) |
| `--brand-primary` | Nút hành động chính (chữ `#FFFFFF`) | `#007A3D` | `#00A859` | `5.45:1` (AA) |
| `--brand-primary-hover` | Trạng thái hover nút chính | `#006130` | `#10B981` | `7.1:1` (AAA) |
| `--brand-vivid` | Đường gạch chân tab active, biểu đồ kênh | `#00A859` | `#34D399` | Đồ họa `> 3:1` |
| `--brand-lotus-red` | Cánh Hoa Thịnh Vượng trên Logo | `#E30613` | `#F43F5E` | — |
| `--border-subtle` | Đường kẻ chia bảng và dải Summary `1px` | `rgba(11, 31, 23, 0.10)` | `rgba(236, 253, 243, 0.10)` | Cấu trúc |
| `--border-control` | Viền ô input, select, nút thứ cấp | `#7C9287` | `#4B6358` | `3.2:1` (AA UI) |

### 2.2. Mã màu Mức độ Ưu tiên Tài chính (`P0` – `P4`)

Mọi nhãn trạng thái **bắt buộc hiển thị đồng thời Icon + Mã (`P0`..`P4`) + Nhãn chữ** (không bao giờ chỉ phân biệt bằng màu sắc):

| Mức ưu tiên | Ý nghĩa nghiệp vụ | Màu chữ / Icon | Nền Badge (Light) | Viền Badge |
| :--- | :--- | :--- | :--- | :--- |
| **`P0`** | Tiền khách hàng (Thu trùng, hủy chưa hoàn, lỗi refund) · SLA 24h · 2 cấp duyệt | `#B91C1C` | `#FEF2F2` | `#FECACA` |
| **`P1`** | Thất thoát trực tiếp (COD quá hạn, chargeback, hụt két, báo paid giả) | `#C2410C` | `#FFF7ED` | `#FED7AA` |
| **`P2`** | Rò rỉ đối tác (Thu vượt phí hợp đồng, thiếu phí ship, cấn trừ phạt, giam tiền) | `#B45309` | `#FFFBEB` | `#FDE68A` |
| **`P3`** | Lệch sổ sách nội bộ (Chuyển khoản thiếu mã đơn, chưa trích trước phí/hoa hồng) | `#1D4ED8` | `#EFF6FF` | `#BFDBFE` |
| **`P4`** | Khớp chuẩn / Trong hạn SLA & sau giờ cut-off `17:00` (`NO_ACTION_WAIT`) | `#007A3D` | `#ECFDF3` | `#A7F3D0` |

---

## 3. Hệ thống Chữ viết (Typography Scale)

Chỉ sử dụng đúng **2 họ phông chữ** hỗ trợ trọn vẹn dấu tiếng Việt:
1. **Giao diện & Văn bản (`--font-sans`)**: `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (Weights: `400`, `500`, `600`, `700`).
2. **Mã chứng từ & Chuỗi JSON Tool-Call (`--font-mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (Weights: `400`, `500`, `600`).

| Cấp độ chữ | Kích thước (`px` / `rem`) | Line Height | Weight | Quy tắc áp dụng |
| :--- | :--- | :--- | :--- | :--- |
| `Metric / Page Title` | `22px` (`1.375rem`) | `28px` | `700` | Số tiền tổng trên dải Summary Strip (`tabular-nums`), tiêu đề phân hệ |
| `Section Heading` | `15px` (`0.9375rem`) | `22px` | `600` | Tiêu đề khối trong ngăn kéo điều tra & cấu hình Agent |
| `Body Standard` | `14px` (`0.875rem`) | `20px` | `400 / 500` | Lời giải thích của AI Agent, nút bấm, ô nhập liệu |
| `Ledger Table Cell` | `13px` (`0.8125rem`) | `18px` | `400 / 500` | Dòng dữ liệu bảng 2.400 đơn, số tiền VND căn phải `tabular-nums` |
| `Column Header / Meta` | `12px` (`0.75rem`) | `16px` | `600` | Tiêu đề cột bảng, nhãn chứng từ gốc, thời gian |

---

## 4. Khoảng cách, Bo góc & Tương tác Vi mô (Spacing, Radii & Motion)

- **Thang khoảng cách (`4px` base grid)**: `4px` (`--space-1`), `8px` (`--space-2`), `12px` (`--space-3`), `16px` (`--space-4`), `24px` (`--space-6`), `32px` (`--space-8`).
- **Bán kính bo góc đồng tâm (`outer = inner + padding`)**:
  - `--radius-sm: 6px` (Nút bấm, ô input, select, badge ưu tiên).
  - `--radius-md: 8px` (Khung bảng sổ cái, khung vết `tool_calls`).
  - `--radius-lg: 12px` (Hộp thoại và ngăn kéo trượt `<dialog>`).
- **Chuyển động có chủ đích**:
  - Nút bấm phản hồi lực nhấn `:active { transform: scale(0.97) }` với `140ms cubic-bezier(0.23, 1, 0.32, 1)`.
  - Ngăn kéo điều tra trượt `220ms cubic-bezier(0.32, 0.72, 0, 1)` kèm `overscroll-behavior: contain`.
  - **Không dùng hiệu ứng chuyển cảnh (`0ms`)** cho thao tác chuyển tab, lọc bảng hoặc gõ phím tắt.

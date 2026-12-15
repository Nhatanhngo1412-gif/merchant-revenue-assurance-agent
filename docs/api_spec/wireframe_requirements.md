# Yêu cầu Thiết kế Màn hình (Wireframe Requirements)
**Người gửi:** Huy (BA) → **Người nhận:** Hưng (Dev / UI-UX Figma)

Tài liệu mô tả 4 màn hình chính cần thiết kế trên Figma/Frontend để trình diễn mượt mà các luồng trong BRD và 3 đơn bắt buộc (`ORD-00047`, `ORD-00373`, `ORD-02186`) cùng 2 cửa hàng (`MCH-018`, `MCH-011`).

---

## Màn hình 1: Dashboard Tổng quan & Danh sách Ngoại lệ
- **Mục tiêu:** Cho phép người dùng nhìn thấy bức tranh tổng thể và lọc nhanh các đơn cần xử lý.
- **Thành phần bắt buộc:**
  1. **Thanh lọc (Filter Bar):** Chọn `Merchant` (tất cả hoặc `MCH-018`, `MCH-011`), `Kênh` (`POS`, `WEB`, `SHOPEE`...), `Mã nguyên nhân` (22 mã), `Đội xử lý`, `Mức độ ưu tiên` (`High`/`Medium`/`Low`), ô tìm kiếm `order_id`.
  2. **4 Thẻ KPI (Summary Cards):**
     - Tổng đơn đã quét (`2.400`)
     - Số ca ngoại lệ cần xử lý (`is_exception = 1`)
     - Số ca đang trong hạn (`IN_TRANSIT` - màu xanh/xám trung tính để chứng minh không báo động giả)
     - Tổng tiền lệch (`Total Open Exposure VND` - tách rõ **Đang thiếu (+)** và **Giữ thừa (-)**).
  3. **Bảng danh sách đơn (Data Table):**
     - Cột: `Order ID` | `Merchant` | `Kênh / Cổng` | `Net Hợp Đồng` | `Thực Nhận` | `Exposure (VND)` | `Mã Nguyên Nhân (Badge)` | `Đội phụ trách` | `Trạng thái duyệt` | `Hành động (Xem chi tiết)`.
     - Dòng có `requires_second_approval = true` (`> 1.000.000đ` hoặc sửa sổ) phải có icon/nhãn cảnh báo **"Cần duyệt cấp 2"**.

---

## Màn hình 2: Chi tiết Đơn hàng, Bằng chứng Đối soát & Phê duyệt (Core Demo Screen)
- **Mục tiêu:** Trình diễn trực tiếp 3 đơn `ORD-00047`, `ORD-00373`, `ORD-02186` với đầy đủ bằng chứng số học và cơ chế Human-in-the-loop.
- **Bố cục đề xuất (2 cột):**
  - **Cột trái (60%) — Dòng chảy tiền & Bằng chứng đa nguồn:**
    - **Stepper 5 chặng (Timeline):** `Đơn bán (OMS)` → `Thanh toán (Payment/COD)` → `Lệnh chi (Settlement)` → `Sao kê (Bank)` → `Sổ kế toán (AR/GL)`. Chặng nào lệch hoặc thiếu hiển thị màu đỏ/vàng.
    - **Bảng so sánh số học:** `GMV`, `Giảm giá`, `Ship`, `Phí theo hợp đồng (trích dẫn contract_id)`, `Net hợp đồng`, `Ngày payout kỳ vọng (+1 ân hạn)`, `Tiền thực về`, `Open Exposure`.
    - **Khối Gợi ý khớp ML (chỉ hiện nếu là `TRANSFER_UNMATCHED`):** Danh sách top 3 giao dịch sao kê kèm % độ tin cậy.
  - **Cột phải (40%) — AI Agent Giải thích & Khung Phê duyệt:**
    - **Box AI Explanation:** Hiển thị lý do ngắn gọn, trích dẫn đúng mã chứng từ (`TXN-...`, `STL-...`, `BNK-...`) và đề xuất hành động cụ thể cho đội nhận việc (`default_owner`).
    - **Khung Quyết định (Human Approval Panel):**
      - Nhãn thông báo an toàn: *"Agent không tự hoàn tiền / sửa sổ. Vui lòng kiểm tra bằng chứng trước khi duyệt."*
      - Ô nhập `Ghi chú / Lý do` (bắt buộc nếu Reject).
      - 2 nút rõ ràng: **[Approve Đề Xuất]** (xanh) và **[Reject]** (đỏ).
      - Nếu `is_exception = 0` (`IN_TRANSIT` như `ORD-02186`), ẩn nút duyệt hoàn tiền, chỉ hiện nút *"Đánh dấu đã theo dõi"*.

---

## Màn hình 3: Góc nhìn Cửa hàng & Tư vấn Kênh VPBank (`MCH-018` & `MCH-011`)
- **Mục tiêu:** Đáp ứng yêu cầu mục 5 của đề bài (tư vấn kênh thu tiền & giải pháp VPBank).
- **Thành phần bắt buộc:**
  1. **Header Merchant:** Tên cửa hàng, loại hình (`company`/`household`), tổng doanh thu, tổng exposure.
  2. **Bảng hiệu quả theo Kênh/Cổng:** Liệt kê từng cổng/kênh cửa hàng đang dùng (`VNPAY`, `MOMO`, `JNT`, `GHTK`, `SHOPEE`...) với tỷ lệ lỗi và tổng tiền đang kẹt.
  3. **Khối Khuyến nghị Giải pháp VPBank:**
     - Đối chiếu dịch vụ hiện tại với hệ sinh thái VPBank (`MerchantQR`, `POS/SmartPOS`, `SoftPOS`, `EcomPay Gateway`).
     - Có banner/ghi chú minh bạch: *"Các chỉ số phí/SLA minh họa của VPBank mang tính giả định tham khảo theo tài liệu snapshot 07/12/2026."*

---

## Màn hình 4: Nhật ký Kiểm toán (Audit Log)
- **Mục tiêu:** Chứng minh tuân thủ `BR-04` và `NFR-04`.
- **Thành phần:** Bảng lịch sử bất biến gồm: `Thời gian` | `Mã Đề Xuất` | `Đơn hàng` | `Người thực hiện` | `Cấp duyệt (1/2)` | `Quyết định (Approve/Reject)` | `Ghi chú`.

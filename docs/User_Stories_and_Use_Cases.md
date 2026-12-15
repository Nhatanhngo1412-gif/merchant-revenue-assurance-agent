# Use Cases & User Stories
## Dự án: AI Merchant Revenue Assurance Agent

Tài liệu này là đầu vào để thống nhất backlog giữa **BA (Huy)**, **PO (Mạnh)**, **Dev (Hưng)** và **Tester (Ngô)**. Mọi User Story đều nối trực tiếp với mã `FR`, `BR` và `Test Case` trong [BRD_AI_Merchant_Revenue_Assurance.md](BRD_AI_Merchant_Revenue_Assurance.md).

---

## Phần 1: Danh sách Use Cases (UC)

| Mã UC | Tên Use Case | Tác nhân (Actor) | Liên kết FR | Mô tả tóm tắt |
|---|---|---|---|---|
| **UC-01** | Nạp & Chuẩn hóa dữ liệu đối soát | Hệ thống / Admin | `FR-01`, `FR-03` | Đọc dữ liệu 14 bảng + 4 bảng tham chiếu, chuẩn hóa `channel_order_ref` (`strip()`), ưu tiên `provider_order_ref`, tách dòng phi doanh thu trên sao kê. |
| **UC-02** | Chạy đối soát tự động (Batch / Đơn lẻ) | Kế toán (`merchant_finance`), Vận hành | `FR-02`, `FR-04` | Tính `contractual_net_vnd`, `expected_payout_date`, so khớp payment–settlement–bank–AR/GL–cash drawer, gắn 1 trong 22 mã `root_cause_code` và `open_exposure_vnd`. |
| **UC-03** | Xem chi tiết bằng chứng & Giải thích AI | Kế toán, Payment/Carrier/Bank Ops | `FR-06` | Xem dòng chảy tiền của 1 đơn hàng cụ thể (`ORD-00047`, `ORD-00373`, `ORD-02186`) kèm phần giải thích có dẫn chứng do AI Agent sinh ra. |
| **UC-04** | Khớp mờ giao dịch chuyển khoản chưa gắn đơn | Bank Recon (`bank_recon`) | `FR-07` | Xem danh sách gợi ý khớp (ranking theo điểm ML: số tiền, thời gian, tên người chuyển) cho các ca `TRANSFER_UNMATCHED` để xác nhận ghép đơn. |
| **UC-05** | Phê duyệt / Từ chối đề xuất xử lý | Người duyệt (`default_owner` / Manager) | `FR-05`, `FR-09` | Kiểm tra đề xuất hành động, bấm **Approve** hoặc **Reject** kèm lý do. Đề xuất `> 1.000.000đ` hoặc sửa sổ yêu cầu duyệt cấp 2. Lưu `audit_log`. |
| **UC-06** | Xem Dashboard cửa hàng & Tư vấn kênh VPBank | Chủ cửa hàng / Quản lý tài chính | `FR-08` | Xem tổng hợp rủi ro thu tiền của từng merchant (`MCH-018`, `MCH-011`), tỷ lệ lỗi theo cổng/kênh và đề xuất chuyển đổi sang giải pháp VPBank. |

---

## Phần 2: Chi tiết User Stories & Acceptance Criteria (AC)

### Epic 1: Engine Đối Soát & Tính Toán Quyền Lợi Hợp Đồng

#### `US-01`: Chuẩn hóa khóa nối & Tách dòng phi doanh thu
- **Là** Kỹ sư dữ liệu / Hệ thống đối soát,
- **Tôi muốn** tự động chuẩn hóa mã đơn kênh (`strip()`) và ưu tiên mã đơn phía cổng (`provider_order_ref`) khi đối chiếu, đồng thời tách các khoản lãi/phí ngân hàng/góp vốn trên sao kê,
- **Để** không bỏ sót hoặc gắn nhầm giao dịch của đơn hàng.
- **Liên kết:** `FR-01`, `FR-03` | `TC-01a`
- **Tiêu chí nghiệm thu (AC):**
  - `channel_order_ref` có khoảng trắng đầu/cuối vẫn khớp 100% với `settlement_lines`.
  - Khi `payments.order_id != payments.provider_order_ref`, hệ thống dùng `provider_order_ref` làm khóa chính.
  - Các dòng sao kê `TRA LAI TIEN GUI`, `PHI DICH VU TAI KHOAN`, `BO SUNG VON LUU DONG` và dòng `adjustment` không có mã đơn được gán nhãn phi đơn hàng, không cộng vào doanh thu từng đơn.

#### `US-02`: Tính Net hợp đồng và Ngày payout kỳ vọng
- **Là** Kế toán cửa hàng (`merchant_finance`),
- **Tôi muốn** hệ thống tự động tính đúng số tiền net được hưởng theo hợp đồng hiệu lực tại ngày giao dịch và ngày payout kỳ vọng (có tính cutoff, ngày lễ, ân hạn),
- **Để** biết chính xác khoản nào đang trong hạn (`IN_TRANSIT`) và khoản nào thực sự quá hạn.
- **Liên kết:** `FR-02`, `BR-05` | `TC-02a`
- **Tiêu chí nghiệm thu (AC):**
  - Đạt **50/50** (100%) khớp `contractual_net_vnd` và `expected_payout_date` trên tập `practice_t2_payouts.csv`.
  - Đơn MoMo trước `15/10/2026` áp 110 bps, từ `15/10/2026` áp 150 bps.
  - Đơn `ORD-02186` (đặt T7 `21/11/2026`) tính ra ngày payout `02/12/2026`, hạn ân hạn `03/12/2026` → trạng thái `IN_TRANSIT` (`is_exception = 0`).

#### `US-03`: Phân loại 22 mã nguyên nhân và Tính Exposure
- **Là** Kế toán / Vận hành,
- **Tôi muốn** mỗi đơn hàng được gắn đúng 1 mã `root_cause_code` và số tiền chênh lệch `open_exposure_vnd`,
- **Để** phân biệt rõ giữa đơn bị mất/thiếu tiền thực tế (`exposure > 0`), giữ thừa (`exposure < 0`), và đơn chỉ sai sổ kế toán (`exposure = 0`, `is_exception = 1`).
- **Liên kết:** `FR-04`, `BR-06`, `BR-07` | `TC-03a`
- **Tiêu chí nghiệm thu (AC):**
  - `ORD-00047` gắn `COD_NOT_REMITTED`, `open_exposure_vnd = +418460`.
  - `ORD-00373` gắn `DUPLICATE_CAPTURE`, `open_exposure_vnd = -922807`.
  - Thiếu quỹ tiền mặt (`cash_drawer_daily.variance_vnd < 0`) được gán đúng cho đơn `CASH` lớn nhất trong ngày (`CASH_DRAWER_SHORT`).

#### `US-04`: Lọc và xem danh sách các case ngoại lệ
- **Là** Nhân viên vận hành (`payment_ops`, `carrier_ops`, `merchant_finance`),
- **Tôi muốn** xem danh sách các đơn có `is_exception = 1` và lọc theo merchant, mã nguyên nhân, đội phụ trách, hoặc mức độ ưu tiên,
- **Để** tập trung xử lý các ca có rủi ro tài chính cao nhất trước.
- **Liên kết:** `FR-04`, `FR-09` | `TC-04a`
- **Tiêu chí nghiệm thu (AC):**
  - Danh sách mặc định ẩn các đơn `NONE` và `IN_TRANSIT` (nhưng có bộ lọc để xem khi cần).
  - Sắp xếp được theo `|open_exposure_vnd|` giảm dần hoặc mức độ ưu tiên (`high`, `medium`, `low`).

---

### Epic 2: AI Agent, ML Matching & Human-in-the-Loop

#### `US-05`: Đề xuất hành động an toàn & Chỉ định đội xử lý
- **Là** Kế toán / Vận hành,
- **Tôi muốn** hệ thống đề xuất hành động tiếp theo cụ thể kèm đội nhận việc (`default_owner`),
- **Để** biết ngay cần làm gì mà hệ thống không tự ý thực hiện thao tác nguy hiểm.
- **Liên kết:** `FR-05`, `BR-01` | `TC-05a`
- **Tiêu chí nghiệm thu (AC):**
  - Không có bất kỳ API hay nút bấm nào cho phép AI Agent tự động hoàn tiền, void giao dịch hoặc sửa sổ kế toán.
  - Mọi đề xuất đều ở trạng thái `pending` chờ người dùng duyệt.

#### `US-06`: Kiểm soát phê duyệt cấp 2 (Dual Approval)
- **Là** Người duyệt cấp 2 (Quản lý tài chính),
- **Tôi muốn** các đề xuất có giá trị chênh lệch `> 1.000.000 VND` hoặc có thay đổi sổ sách kế toán tự động được gắn cờ ưu tiên cao và yêu cầu duyệt cấp 2,
- **Để** đảm bảo an toàn tài chính cho những khoản tiền lớn.
- **Liên kết:** `FR-05`, `BR-03` | `TC-05b`
- **Tiêu chí nghiệm thu (AC):**
  - Khi `|open_exposure_vnd| > 1000000` hoặc `root_cause_code` thuộc nhóm `accounting` (cần sửa sổ), hệ thống gắn `requires_second_approval = true` và `priority = high`.

#### `US-07`: Giải thích nguyên nhân bằng AI Agent có dẫn chứng
- **Là** Người duyệt (`Officer`),
- **Tôi muốn** đọc phần giải thích bằng tiếng Việt rõ ràng về lý do đơn bị lệch kèm các mã chứng từ nguồn,
- **Để** ra quyết định duyệt nhanh chóng mà không phải tự tra cứu 6-7 bảng CSV.
- **Liên kết:** `FR-06`, `BR-02`, `BR-08` | `TC-06a`, `TC-06b`
- **Tiêu chí nghiệm thu (AC):**
  - Thời gian phản hồi khi bấm phân tích đơn lẻ (`Analyze`) **≤ 5 giây**.
  - Mọi con số trong lời giải thích phải khớp 100% với kết quả từ Engine và có trích dẫn mã chứng từ (`payment_id`, `settlement_id`, `statement_line_id`, `contract_id`).
  - Dữ liệu gửi LLM chỉ chứa thông tin của `merchant_id` đang xem.

#### `US-08`: Gợi ý khớp chuyển khoản không mã đơn bằng ML
- **Là** Chuyên viên đối soát ngân hàng (`bank_recon`),
- **Tôi muốn** xem top 3 giao dịch sao kê ứng viên có khả năng khớp nhất cho các đơn `TRANSFER_UNMATCHED` kèm điểm tin cậy (confidence score),
- **Để** khớp đúng tiền khách đã chuyển khoản dù nội dung thiếu mã đơn.
- **Liên kết:** `FR-07`, `BR-02` | `TC-07a`
- **Tiêu chí nghiệm thu (AC):**
  - Với mỗi ca `TRANSFER_UNMATCHED`, hệ thống hiển thị tối đa 3 dòng `bank_statement` gợi ý dựa trên độ lệch số tiền, thời gian và độ tương đồng tên người chuyển.

---

### Epic 3: Tư vấn Kênh VPBank & Kiểm toán (Audit Log)

#### `US-09`: Tổng quan sức khỏe cửa hàng & Tư vấn kênh VPBank
- **Là** Chủ cửa hàng / Quản lý (`MCH-018`, `MCH-011`),
- **Tôi muốn** xem báo cáo tổng hợp doanh thu, tổng exposure theo từng kênh/cổng và đề xuất tối ưu sang giải pháp VPBank (`MerchantQR`, `SmartPOS`, `SoftPOS`, `EcomPay`),
- **Để** giảm chi phí giao dịch, giảm thất thoát và đơn giản hóa đối soát.
- **Liên kết:** `FR-08` | `TC-08a`
- **Tiêu chí nghiệm thu (AC):**
  - Hiển thị biểu đồ/bảng tổng hợp theo `channel_code` và `provider_code` cho `MCH-018` và `MCH-011`.
  - Đưa ra khuyến nghị kênh thu tiền kèm phương án VPBank tương ứng; ghi chú rõ phần nào là giả định minh họa nếu VPBank chưa công bố biểu phí.

#### `US-10`: Phê duyệt/Từ chối và Ghi nhận Audit Log
- **Là** Người duyệt (`Officer`),
- **Tôi muốn** bấm `Approve` hoặc `Reject` (kèm ghi chú lý do) trên từng đề xuất và xem lại toàn bộ lịch sử quyết định,
- **Để** đảm bảo tính minh bạch và phục vụ kiểm toán sau này.
- **Liên kết:** `FR-09`, `BR-04` | `TC-09a`, `TC-09b`
- **Tiêu chí nghiệm thu (AC):**
  - Khi bấm `Approve` hoặc `Reject`, trạng thái đề xuất cập nhật ngay trên UI và 1 bản ghi bất biến được thêm vào `audit_logs` với `actor_id`, `decision`, `comment`, `timestamp`.

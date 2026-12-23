# RevGuard — Kịch bản Quay Video Demo 4 Phút 30 Giây (Deliverable #11)

- **Bản chạy thực tế:** https://merchant-revenue-assurance-agent.vercel.app/ (hoặc local `http://127.0.0.1:5173` + FastAPI `:8000`)
- **Commit nộp bài:** Đọc rõ mã commit mới nhất ở giây đầu tiên của video (`git rev-parse --short HEAD` trên nhánh `production` / `main`)
- **Ngày chốt đối soát chuẩn (`as_of_date`):** `2026-12-02`
- **Lưu ý bảo mật:** Toàn bộ tên/SĐT khách mua đã được che ẩn theo Nghị định 13/2023/NĐ-CP trên mọi màn hình và log.

---

## Chặng 1 (0:00 – 0:45) — Mở đầu trắng sạch & Nạp dữ liệu BTC thật
1. Nêu tên dự án **RevGuard — AI Merchant Revenue Assurance Agent**, mục tiêu giúp cửa hàng biết chính xác tiền đáng ra nhận, phát hiện thất thoát đa kênh và hành động an toàn có phê duyệt con người, và đọc mã commit GitHub.
2. Cho thấy màn hình mở đầu ở tab **Đối soát** hoàn toàn trống (`0` đơn, `0` phiếu duyệt chờ sẵn — không dữ liệu bịa sẵn).
3. Bấm **Chọn thư mục dữ liệu BTC** → chọn thư mục `dataset/` (tự nhận diện 15 tệp CSV, nén `gzip` trên trình duyệt còn `~658 KB`) → bấm **Bước 2: Ghép bảng & soát tiền theo hợp đồng**.
4. Chốt thanh KPI Bước 2 của **`MCH-018 · Organic Góc Bếp`**:
   - Tỷ lệ khớp **`86.44%`** · Phí thực tế TB **`1.89%`** · Tốc độ tiền về TB **`2.7` ngày** · dải **Thời gian quá hạn** (`0–7 ngày`, `8–30 ngày`, `31–60 ngày`, `>60 ngày`) · nút **Xuất CSV**.

## Chặng 2 (0:45 – 1:40) — Tình huống 1 (`ORD-00047`) & SSE Live 8-Tool Streaming
1. Bấm chip nhanh **`ORD-00047 · Trễ tiền thu hộ`** (`MCH-018`).
2. Cho giám khảo thấy **tiến độ streaming trực tiếp từng công cụ chỉ đọc (SSE)**: AI mở lần lượt `8/8` nguồn (`tool_get_order` → `tool_get_contract` → `tool_get_carrier_cod` → … → `tool_get_reconciliation_verdict`), tuyệt đối không dùng AI tính tiền (`0% LLM Math`).
3. Chỉ rõ kết quả:
   - Đặt ngày lễ Quốc khánh `02/09/2026` → tính từ `03/09/2026` + `7` ngày làm việc = hẹn về `14/09/2026` (ân hạn `15/09/2026`).
   - Phải nhận **`418.460 ₫`**, thực nhận `0 ₫`, chênh lệch **`+418.460 ₫`** (`COD_NOT_REMITTED · P1`), trích dẫn thật `CTR-0211`, `PAY-000045`, `SHP-000003` (`JNT00000002`), kèm 6 chốt kiểm định **Đạt** và bản nháp thư đối soát J&T (chưa tự gửi).
4. Thử bấm 1 câu hỏi nhanh ở ô **Hỏi thêm trợ lý AI** (ví dụ *"Giải thích cách tính phí & ngày hẹn tiền về?"*) để minh họa hỏi đáp ngữ cảnh trực tiếp.

## Chặng 3 (1:40 – 2:35) — Tình huống 2 (`ORD-00373` · Tiền khách hàng `P0`) & Maker-Checker 2 Cấp (`HTTP 409`)
1. Bấm chip **`ORD-00373 · Thu trùng tiền khách · MCH-011`** (`Denim Dust Studio`).
2. Chỉ rõ: Net hợp đồng **`922.807 ₫`**, cổng VNPAY thu trùng 2 lần (`PAY-000368`, `PAY-000369`) và chuyển về sao kê `1.845.614 ₫` → giữ thừa tiền khách **`-922.807 ₫`** (`DUPLICATE_CAPTURE · P0`, ưu tiên cao nhất, bắt buộc **2 người duyệt độc lập**).
3. Bấm **`Bước 4: Gửi người duyệt (cần 2 người ký)`** (tạo phiếu tức thì `<100ms`) → sang tab **Duyệt xử lý**:
   - Đang ở vai **Kế toán (`Nguyễn Lan Anh`)**: bấm duyệt Bước 1 → chuyển `Chờ chủ quán duyệt`.
   - Thử cố duyệt luôn Bước 2 bằng cùng tài khoản → hệ thống **chặn `HTTP 409`** (không cho 1 người tự duyệt 2 cấp).
   - Đổi vai sang **Chủ cửa hàng (`Trần Minh Quân`)** ở menu trái → ký duyệt Bước 2 → nhập mã chứng từ `VNPAY-RF-20261202` đóng hồ sơ.

## Chặng 4 (2:35 – 3:15) — Tình huống 3 (`ORD-02186` · Chống báo động giả) & Tình huống 4 (`ORD-01267` / `ORD-00315`)
1. Quay về tab **Đối soát** → bấm chip **`ORD-02186 · Sau 17h · Đang chờ`** (`MCH-018`):
   - Đặt Thứ Bảy `21/11/2026 18:58` (sau cut-off `17:00`) → ngày gốc Thứ Hai `23/11` + `7` ngày làm việc = hạn payout `02/12`, ân hạn `03/12`.
   - Hệ thống kết luận **`IN_TRANSIT · P4 · 0 ₫`**, ép rỗng thư đòi tiền và **khóa cứng nút gửi khiếu nại** (`NO ACTION / WAIT`).
2. Bấm nhanh **`ORD-01267 · Bị trừ vượt phí · MCH-033`** (`+33.128 ₫` mất tiền thật do OnePay trừ vượt biểu phí) và **`ORD-00315 · Lệch sổ kế toán`** (`0 ₫` đòi đối tác, chỉ điều chỉnh sổ nội bộ cần 2 người duyệt) để chứng minh tách bạch mất tiền thật vs lệch sổ kế toán.

## Chặng 5 (3:15 – 4:30) — Tab Phân tích & Tư vấn (`MCH-018` & `MCH-011`), Consent Roadmap & Bảo mật
1. Mở tab **Phân tích & Tư vấn** (`/insights`) cho `MCH-018` (`Organic Góc Bếp`) và chuyển thử `MCH-011` (`Denim Dust Studio`):
   - Tab `Gợi ý dịch vụ VPBank`: chỉ rõ hành động kênh (`Giữ kênh`, `Đổi sang QR động`, `Đổi cổng thanh toán`, `Tách tài khoản`), cột **Tốt hơn khi:**, và bấm **Phân tích 6 kênh** để AI chạy live `SYSTEM_PROMPT_ADVISORY`.
   - Tab `Theo 6 kênh bán`: chỉ đủ 7 cột (`Tỷ lệ khớp`, `Khấu trừ & Phí thực tế`, `Tốc độ tiền về`, `Đáng ra nhận`, `Tiền đang lệch`).
   - Tab `Ngoài bán hàng & Điều chỉnh kỳ`: chỉ rõ lãi ngân hàng, tiền chủ quán nạp thêm (cảnh báo trộn dòng tiền) được tách khỏi doanh thu bán hàng.
2. Mở tab **Chia sẻ & Lịch sử** (`/governance`):
   - Bấm **Thử xem dữ liệu quán khác (sẽ bị chặn)** → hiện lỗi `HTTP 403` và ghi ngay vào lịch sử bất biến.
   - Đổi vai **Chủ cửa hàng**, bật công tắc **`Chia sẻ doanh thu sạch để xét hạn mức vay` (`Lộ trình mở rộng - Roadmap`)**.
3. Mở tab **Quản lý cửa hàng** (`/portfolio`, vai **Chuyên viên VPBank**):
   - Chỉ bảng 40 cửa hàng + tab `Giao dịch ngoài bán hàng (29 cảnh báo trộn dòng tiền)` → thấy `MCH-018` vừa mở khóa doanh thu xác thực (Roadmap), trong khi 39 quán còn lại vẫn khóa chặt.
4. Kết nhanh ở tab **Trợ lý AI** (`/settings`): cho giám khảo thấy trạng thái **Trực tiếp**, `8` công cụ chỉ đọc · `0` quyền ghi, và nút **Kiểm tra kết nối AI**.

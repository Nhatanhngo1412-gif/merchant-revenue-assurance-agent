# Snapshot dịch vụ chấp nhận thanh toán của VPBank

Tài liệu này giúp đội thi làm phần so sánh "giải pháp VPBank và giải pháp thị trường" (đề bài Chủ đề 2, mục 6.3 và 8.1). Ban tổ chức tóm tắt từ thông tin VPBank công bố, đọc ngày 07/12/2026. Đây không phải dữ liệu trong sandbox và không phải cam kết sản phẩm.

## VPBank cung cấp gì

VPBank giới thiệu một hệ sinh thái chấp nhận thanh toán cho SME, hộ kinh doanh và doanh nghiệp lớn, gồm mã QR, máy POS cố định và di động, và cổng thanh toán trực tuyến.

| Giải pháp | Mô tả ngắn | Giao dịch tương tự trong sandbox |
|---|---|---|
| MerchantQR / QR Payment | Một mã QR tĩnh hoặc động nhận chuyển khoản và thanh toán gắn thẻ qua VietQR, Visa, Mastercard, UnionPay, và một số mạng QR xuyên biên giới (Thái Lan, Campuchia, Lào, Trung Quốc, Hàn Quốc, Singapore). Tiền quyết toán bằng VND. | `method_code` = VIETQR, TRANSFER |
| POS và SmartPOS | Máy để bàn và máy không dây, nhận thẻ chip, thẻ từ, thẻ không tiếp xúc và mã QR động theo từng đơn. | `channel_code` = POS với `method_code` = CARD |
| SoftPOS (Tap to Phone / NEO Accept) | Biến điện thoại có NFC thành thiết bị nhận thẻ không tiếp xúc qua ứng dụng VPBank NEO hoặc VPBank NEOBiz, không cần thêm phần cứng. | `channel_code` = POS với `method_code` = CARD |
| EcomPay Gateway | Cổng nhận thẻ và ví điện tử cho website và ứng dụng thương mại điện tử. | `channel_code` = WEB với `method_code` = CARD, EWALLET, QR_GATEWAY |

Cột cuối chỉ giúp đội thi hình dung loại giao dịch. Trong sandbox, các giao dịch này đi qua nhà cung cấp giả lập, không qua VPBank.

## Những gì không có

- **Biểu phí, thời gian quyết toán (SLA) và điều kiện đăng ký** không được nêu trong nguồn này. Không lấy phí hay SLA của bộ dữ liệu làm phí của VPBank, và ngược lại.
- Không có thông tin về dữ liệu đối soát (file quyết toán, API, mã tham chiếu) mà merchant nhận được. Nếu giải pháp của đội dựa vào dữ liệu đó, ghi rõ là giả định.
- Tên nhà cung cấp trong sandbox (`ONEPAY`, `VNPAY`, `MOMO`, …) là nhãn của hợp đồng giả lập, không mô tả biểu phí thật của các đơn vị đó.

## Cách dùng khi so sánh

- So theo bài toán đội đã chọn: chi phí, công sức triển khai, giá trị mang lại và quyền truy cập dữ liệu đối soát (đề bài, mục 6.3).
- Mọi con số về phí, thời gian hay thị phần phải có nguồn bên ngoài ghi ngày. Không có nguồn thì ghi là giả định minh họa.
- Kiểm tra lại thông tin trên trang chính thức của VPBank trước khi đưa vào BRD. Tài liệu này chỉ là điểm bắt đầu.

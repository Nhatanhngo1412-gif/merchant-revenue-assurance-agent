# Tập luyện tập — Chủ đề 2

50 đơn lấy từ bộ dữ liệu công khai, không gồm các đơn bắt buộc trình diễn (ORD-00047, ORD-00373, ORD-02186). Dùng để đội tự kiểm tra logic. Không nộp file này và không có chấm tự động.

`practice_t2_payouts.csv`: tính theo luật payout ở Phụ lục A của đề bài.

| Cột | Ý nghĩa |
|---|---|
| `order_id` | Đơn |
| `contractual_net_vnd` | Số tiền cửa hàng được nhận theo hợp đồng. Để trống khi đơn không có giao dịch thu thành công hoặc COD chưa được hãng xác nhận thu, hoặc khi không xác định được tuyến thẻ (nội địa hay quốc tế) từ phí thực thu |
| `expected_payout_date` | Ngày payout kỳ vọng, `YYYY-MM-DD`. Để trống khi đơn không có giao dịch thu thành công hoặc COD chưa được hãng xác nhận thu |

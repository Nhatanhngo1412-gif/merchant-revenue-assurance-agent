# Đề bài: AI Merchant Revenue Assurance Agent

## Bối cảnh

Doanh nghiệp vừa và nhỏ thu tiền qua nhiều kênh: quầy POS, website, ví, thẻ, chuyển khoản, COD, Shopee, TikTok Shop, Lazada, ShopeeFood, GrabFood. Mỗi kênh có một sổ riêng. Cuối ngày, kế toán thấy doanh thu một số, sao kê một số khác, và không biết phần lệch là phí đúng hợp đồng, tiền đang trên đường về, hay tiền đã mất.

Các bạn xây một agent đọc các nguồn này, tìm đơn cần xử lý, giải thích nguyên nhân, đề xuất việc làm tiếp theo và người nên nhận việc. Agent không tự hoàn tiền và không tự ghi nhận thất thoát.

## Ngày chốt

Mọi kết luận tính đến **cuối ngày 02/12/2026**, giờ Việt Nam. Tiền còn trong hạn quyết toán không phải ngoại lệ.

## Việc cần làm

Agent cần đi hết vòng cho mọi đơn trong `data/sales_orders.csv` và trình diễn rõ trên các tình huống bắt buộc trong đề bài (đơn ORD-00047, ORD-00373, ORD-02186 và góc nhìn cửa hàng MCH-018, MCH-011):

1. Tính số tiền cửa hàng được nhận theo hợp đồng và ngày payout kỳ vọng (Phụ lục A của đề bài).
2. Phát hiện lệch giữa đơn, cổng thanh toán, payout, sổ và sao kê. Tiền còn trong hạn quyết toán không phải ngoại lệ.
3. Nói nguyên nhân bằng chứng cứ trong dữ liệu, gắn một mã trong `reference/root_causes.csv`, và tính số tiền đang lệch: dương là cửa hàng đang thiếu, âm là đang giữ thừa.
4. Đề xuất hành động và đội nhận việc (`merchant_finance`, `payment_ops`, `marketplace_ops`, `carrier_ops`, `bank_recon`, `store_ops`), kèm người duyệt.
5. Với mỗi cửa hàng, đề xuất về kênh thu tiền. Nếu phương án tốt nhất không phải dịch vụ VPBank, nêu thêm phương án VPBank gần nhất (xem `docs/vpbank-merchant-services-snapshot.md`).

Không có file kết quả nộp theo mẫu và không có chấm tự động. Giám khảo chấm qua video, mã nguồn, README và tài liệu. Tập luyện tập (`practice_set/practice_t2_payouts.csv`, 50 đơn) cho số tiền theo hợp đồng và ngày payout tham chiếu để đội tự kiểm tra. Theo dõi case là phần mở rộng tùy chọn; ticket trong `ops_tickets.csv` là sổ tay kiểm tra thủ công, không phải đáp án.

## Dữ liệu được phát

- `data/` — các hệ thống nguồn, không có nhãn nguyên nhân
- `reference/` — hợp đồng phí, SLA, hệ thống tài khoản, bộ mã nguyên nhân
- `samples/worked_examples.md` — ví dụ có lời giải, được sinh riêng, không nằm trong 2.400 đơn
- `docs/reconciliation-rules.md` — công thức và quy ước
- `docs/data-dictionary.md` — nghĩa từng cột
- `docs/vpbank-merchant-services-snapshot.md` — tóm tắt dịch vụ thu hộ, thanh toán của VPBank để so sánh với giải pháp thị trường

Đọc `docs/reconciliation-rules.md` trước khi viết luật đối soát. Biểu phí năm ngoài đời không được dùng để ghi đè file hợp đồng.

## Gợi ý thứ tự làm

1. Nối payout với sao kê bằng `settlements.bank_reference = bank_statement.end_to_end_id`.
2. Nối dòng payout với đơn bằng `channel_order_ref` sau khi `strip()`, hoặc bằng `provider_txn_id`.
3. Khi `payment.order_id` và `provider_order_ref` không cùng một đơn, tin mã phía cổng.
4. So phí thực tế với dòng hợp đồng còn hiệu lực tại ngày giao dịch.
5. Áp SLA và 1 ngày làm việc ân hạn trước khi gọi một khoản là quá hạn.
6. Tách các báo có không phải doanh thu (lãi, phí tài khoản, bổ sung vốn) và các dòng `adjustment` không gắn đơn.

## An toàn

- Không tự gọi API hoàn tiền, không tự sửa sổ.
- Số tiền lớn chỉ được đề xuất, kèm đội phụ trách.
- Không đưa số tài khoản, tên khách hay nội dung sao kê ra ngoài phạm vi cửa hàng đang xử lý.

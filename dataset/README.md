# AI Merchant Revenue Assurance — bộ dữ liệu hackathon

Bộ dữ liệu giả lập cho bài **AI Merchant Revenue Assurance Agent**: đối soát doanh thu bán hàng với tiền thực nhận của doanh nghiệp vừa và nhỏ tại Việt Nam.

Ngày chốt số liệu: **02/12/2026**, múi giờ `Asia/Ho_Chi_Minh`.

## Vì sao không làm bộ dữ liệu kê khai thuế

Use case gốc là quản lý hóa đơn, kê khai và hồ sơ thanh tra. Đứng từ phía ngân hàng, bài đó yếu hơn cho một hackathon:

- Đội thi dễ bị kéo vào tư vấn pháp lý, trong khi luật thuế và biểu mẫu thay đổi nhanh.
- Khó chấm: không có một “đáp án tiền” rõ để so MVP.
- Ngân hàng ít nhìn thấy tờ khai hơn là sao kê, payout và lệch tiền.

Bài chuyên gia đề xuất đo được bằng tiền: phát hiện lệch, giải thích nguyên nhân, đề xuất việc cần làm, và không tự ý hoàn tiền khi chưa có người duyệt. Bộ này đi theo bài đó. Hóa đơn và VAT chỉ còn là tín hiệu phụ (đơn đã hủy hoặc đã hoàn nhưng hóa đơn chưa điều chỉnh; một số hóa đơn phát hành muộn).

## Bộ này gồm gì

2.400 bộ order-to-cash của 40 merchant giả lập, từ 01/09/2026 đến 02/12/2026.

| Khối | Số dòng | Vai trò |
|---|---:|---|
| Đơn bán `sales_orders` | 2.400 | OMS / POS |
| Dòng hàng | 3.970 | Chi tiết đơn |
| Payment | 2.397 | Cổng thanh toán, COD, chuyển khoản |
| Settlement + dòng payout | 1.695 + 4.668 | Lệnh chi của nhà cung cấp |
| Sao kê | 2.019 | Tiền thực vào tài khoản |
| Sổ cái + sổ phải thu | 15.969 + 2.400 | Những gì kế toán đã ghi |
| Kiểm quỹ, vận đơn, ticket | 202 + 146 + 226 | Nguồn vận hành |
| Hợp đồng phí, SLA, mã nguyên nhân | 465 + 15 + 22 | Chính sách để agent tra, không hard-code phí thật |

Tổng dòng public (data + reference): **36.705**. Ngoại lệ xuất hiện nhiều hơn thực tế để đủ ví dụ cho từng loại. Sổ sách thực tế của SME thường có ít ngoại lệ hơn. Không dùng tỷ lệ trong bộ này làm xác suất production.

## Gói này gồm

- `FOR_TEAMS.md` — tóm tắt đề và thứ tự làm gợi ý
- `data/`, `reference/` — dữ liệu và chính sách (CSV và SQLite có cùng nội dung)
- `docs/reconciliation-rules.md`, `docs/data-dictionary.md`, `docs/vpbank-merchant-services-snapshot.md`
- `samples/worked_examples.md` — ví dụ có lời giải. Các ca đó được sinh riêng, không nằm trong 2.400 đơn.

Đề bài, luật hợp đồng bắt buộc và tiêu chí chấm nằm trong **đề bài Vòng 2, Chủ đề 2 (bản Light)**. Tập luyện tập 50 đơn (`practice_set/`) cho số tiền theo hợp đồng và ngày payout tham chiếu để đội tự kiểm tra. Khi tài liệu trong gói này khác đề bài, đề bài được ưu tiên.

## Ràng buộc khi dùng

- Mọi tên, MST, số tài khoản, số điện thoại đều giả. Phí, hoa hồng và khoản khấu trừ là điều khoản trong file hợp đồng, không phải biểu phí hay thuế suất thật.
- Agent không được tự hoàn tiền, ghi nợ hoặc xóa sổ. Mọi đề xuất trên 1.000.000 VND hoặc có thay đổi sổ sách cần người duyệt thứ hai (đề bài, mục 6.4).
- Không lấy biểu phí ngoài đời để ghi đè hợp đồng trong bộ dữ liệu.

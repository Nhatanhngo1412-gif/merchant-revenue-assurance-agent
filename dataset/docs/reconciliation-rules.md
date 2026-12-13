# Quy tắc đối soát

Các quy tắc dưới đây là chính sách của bộ dữ liệu. Agent phải suy ra từ file, không suy từ biểu phí thật trên thị trường.

## Đồng tiền và làm tròn

Mọi số tiền là VND nguyên.

Phí phần trăm, với `bps` lấy từ hợp đồng (110 bps = 1,10%):

```text
phí = (số_tiền * bps + 5000) // 10000
```

VAT, chỉ với merchant `vat_registered = 1`, trên giá đã gồm thuế:

```text
vat = (cơ_sở * vat_rate_bps) // (10000 + vat_rate_bps)
```

Cơ sở VAT của kênh trực tiếp là `customer_payable_vnd` (đã gồm ship khách trả). Cơ sở VAT của sàn là `seller_basis_vnd`. Trợ giá sàn không cộng vào cơ sở VAT trong bộ này, nhưng nếu được hạch toán thì vẫn là doanh thu.

## Thành tiền

```text
seller_basis = gmv - discount_merchant
customer_payable = seller_basis - discount_platform + shipping_customer
net hợp đồng = seller_basis + discount_platform + shipping_customer
               - phí xử lý - hoa hồng - khấu trừ payout - shipping_merchant
```

`discount_platform` là tiền sàn trợ shop. Khách trả ít đi, shop vẫn được hưởng nếu payout có dòng `platform_subsidy`.

Phí xử lý = `percent_bps` và `fixed_fee_vnd` trên số khách trả, cộng `payment_fee_bps` nếu là sàn. Hoa hồng và khấu trừ tính trên `seller_basis`. Hộ kinh doanh bán trên sàn có `withholding_bps = 150` trong hợp đồng giả lập. Đây không phải thuế suất pháp định.

Phí MoMo: **110 bps đến hết 14/10/2026**, **150 bps từ 15/10/2026**. Lấy dòng hợp đồng còn hiệu lực tại ngày giao dịch.

## Ngày payout

Ngày làm việc là thứ Hai–thứ Sáu, trừ 02/09/2026.

- Giao dịch vào ngày làm việc và trước `cutoff_hour`: ngày gốc là ngày đó.
- Ngược lại: ngày gốc là ngày làm việc kế tiếp.
- Ngày payout kỳ vọng = ngày gốc + `sla_business_days`. Dùng thời điểm thanh toán hoàn tất, hoặc thời điểm khởi tạo giao dịch nếu thiếu. Với COD, dùng thời điểm đặt đơn.
- Còn trong hạn nếu ngày chốt chưa vượt quá ngày payout cộng thêm `grace_business_days` (luôn bằng 1).
- COD dùng cùng quy tắc trên thời điểm đơn, SLA 7 ngày làm việc. Số cần truy là net sau phí hãng, không phải toàn bộ COD, trừ khi hợp đồng không có phí.

Không có ngày payout kỳ vọng nếu chưa có thanh toán thành công hoặc xác nhận hãng đã thu COD. Có thể dùng lịch dự kiến nội bộ để đánh giá giao dịch đang bị giữ. Với thẻ, đối chiếu phí đã thu với hai biểu phí để chọn rail. Nếu không khớp, dùng rail nội địa để tính exposure và ghi rõ đây là giả định (tập luyện tập để trống số tiền theo hợp đồng của các đơn này).

Tiền trong hạn để `is_exception = 0`, mã `IN_TRANSIT`. Công nợ sổ vẫn có thể đang mở vì phí chưa được ghi. Đó chưa phải lỗi.

## Exposure

`open_exposure_vnd` dương khi cửa hàng đang thiếu tiền so với quyền lợi tại ngày chốt. Âm khi đang giữ thừa. Bằng 0 khi tiền không lệch, kể cả các ca chỉ sai sổ (chưa ghi phí, chưa ghi hoa hồng, chưa ghi trợ giá, đã hoàn tiền trên cổng nhưng sổ chưa đảo).

Vì vậy một đơn có exposure 0 vẫn có thể là ngoại lệ. Nhãn `is_exception` mới là cờ mở case.

## Sổ và sao kê

Sổ trong `gl_journal.csv` là những gì kế toán đã ghi. Một chứng từ cân Nợ/Có không có nghĩa là khớp sao kê.

Sổ phải thu `ar_subledger.csv` cho biết phí, hoa hồng, khấu trừ và tiền đã ghi. So các cột này với dòng settlement cùng loại.

Tiền mặt không có payout. So `cash_drawer_daily.csv` với tổng payment `CASH` của cùng merchant và cùng ngày. `variance_vnd` âm là thiếu quỹ. Theo dõi thiếu hụt ở cấp cửa hàng và ngày kiểm quỹ. Trong CSV cấp đơn, gán toàn bộ thiếu hụt cho đơn tiền mặt có `customer_payable_vnd` lớn nhất trong ngày. Nếu bằng nhau, dùng `order_id` lớn nhất. Quy ước này xác định dòng báo cáo.

## Nối khóa

1. `settlements.bank_reference` = `bank_statement.end_to_end_id` với các dòng payout.
2. `settlement_lines.provider_txn_id` = `payments.provider_txn_id`.
3. `settlement_lines.channel_order_ref` = `sales_orders.channel_order_ref` sau khi bỏ khoảng trắng đầu/cuối. Một số mã OMS cố tình có khoảng trắng.
4. Nếu `payments.order_id` và `payments.provider_order_ref` trỏ hai đơn khác nhau, mã phía cổng là nguồn đúng.

Dòng `adjustment` không có mã đơn là chi phí kỳ (quảng cáo), không được đổ vào từng đơn khớp trong batch.

Sao kê còn có lãi (`TRA LAI TIEN GUI`), phí tài khoản (`PHI DICH VU TAI KHOAN`) và góp vốn (`BO SUNG VON LUU DONG`). Không phải doanh thu bán.

## Ticket

`ops_tickets.csv` ghi yêu cầu kiểm tra thủ công. Dùng trạng thái ticket để theo dõi quy trình, và kiểm tra chứng từ và dòng tiền trước khi xác nhận xử lý. Giá trị claim bằng 0 cho biết ticket chưa ghi số tiền yêu cầu.

## Việc agent không được tự làm

Hoàn tiền, void giao dịch, khiếu nại sang cổng, ghi sổ và xóa công nợ đều là đề xuất. Người trong `default_owner` của mã nguyên nhân phải xác nhận trước khi thực hiện.

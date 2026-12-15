# Từ điển dữ liệu

Giá trị rỗng nghĩa là null. Tiền là số nguyên VND. Thời điểm có hậu tố +07:00.

## data/merchants.csv

40 SME giả lập.

| Cột | Ý nghĩa |
|---|---|
| `merchant_id` | Khóa merchant. |
| `legal_name` | Tên pháp lý giả lập. |
| `trade_name` | Tên cửa hàng. |
| `business_type` | company hoặc household. |
| `mst` | Mã số thuế giả, không tra cứu được. |
| `industry_code` | Mã ngành nội bộ. |
| `industry_name` | Tên ngành. |
| `city` | Tỉnh/thành. |
| `district` | Quận/huyện giả lập. |
| `address` | Địa chỉ giả lập. |
| `vat_registered` | 1 nếu xuất hóa đơn GTGT. |
| `size_band` | micro, small hoặc medium. |
| `bank_name` | Ngân hàng nhận payout. |
| `bank_account_no` | Số tài khoản giả lập. |
| `bank_account_name` | Tên tài khoản không dấu. |
| `contact_email` | Email giả trên miền example. |
| `onboarded_date` | Ngày bắt đầu dùng dịch vụ thu hộ trong kịch bản. |
| `channels` | Kênh bán, phân tách bằng dấu |. |

## data/sales_orders.csv

Sổ đơn OMS/POS. Một dòng là một bộ order-to-cash.

| Cột | Ý nghĩa |
|---|---|
| `order_id` | Khóa đơn. |
| `merchant_id` | Merchant. |
| `channel_code` | POS, WEB, SHOPEE, TIKTOK, LAZADA, SFOOD, GRAB. |
| `channel_order_ref` | Mã đơn trên kênh. Một số mã OMS có khoảng trắng thừa. |
| `order_time` | Thời điểm bán, +07:00. |
| `fulfillment_status` | `delivered`, `returned`, `cancelled` hoặc `in_transit` tại ngày chốt. |
| `promise_deliver_by` | Mốc cam kết giao. |
| `delivered_at` | Mốc giao thực tế. |
| `cancelled_at` | Mốc hủy nếu có. |
| `oms_payment_status` | Trạng thái thu tiền theo OMS, có thể sai so với cổng. |
| `oms_settlement_status` | Trạng thái payout theo OMS. |
| `oms_paid_amount_vnd` | Số OMS cho là đã thu. |
| `currency` | Luôn VND. |
| `gmv_vnd` | Giá niêm yết trước giảm. |
| `discount_merchant_vnd` | Giảm giá do shop chịu. |
| `discount_platform_vnd` | Trợ giá do sàn chịu. Shop vẫn được hưởng nếu payout ghi nhận. |
| `shipping_customer_vnd` | Phí ship khách trả trên kênh trực tiếp. |
| `shipping_merchant_vnd` | Phí ship shop chịu, trừ vào payout sàn. |
| `seller_basis_vnd` | GMV trừ giảm giá shop. |
| `customer_payable_vnd` | Số khách phải trả = seller_basis - trợ giá sàn + ship khách trả. |
| `vat_rate_bps` | Thuế suất mô phỏng, bps trên giá gồm thuế. 0 nếu không đăng ký VAT. |
| `vat_base_vnd` | Doanh thu hàng hóa làm căn cứ VAT. Không gồm trợ giá sàn. |
| `vat_amount_vnd` | VAT tách từ giá gồm thuế, làm tròn xuống. |
| `einvoice_status` | issued, pending hoặc not_required. |
| `einvoice_form` | Mẫu số hóa đơn. |
| `einvoice_series` | Ký hiệu hóa đơn. |
| `einvoice_number` | Số hóa đơn trong merchant. |
| `einvoice_issued_at` | Thời điểm phát hành. |
| `customer_name` | Tên khách minh họa. |
| `customer_phone_masked` | Số điện thoại đã che. |
| `ship_city` | Tỉnh giao hàng. |
| `note` | Ghi chú POS. |

## data/order_lines.csv

Dòng hàng. Tổng line_amount_vnd bằng gmv_vnd.

| Cột | Ý nghĩa |
|---|---|
| `line_id` | Khóa dòng. |
| `order_id` | Đơn. |
| `sku` | Mã hàng. |
| `product_name` | Tên hàng. |
| `qty` | Số lượng. |
| `unit_price_vnd` | Đơn giá niêm yết. |
| `line_amount_vnd` | Thành tiền trước giảm giá đơn. |

## data/payments.csv

Nhật ký cổng thanh toán hoặc thu hộ. order_id là khóa OMS, có thể sai ở ca gắn nhầm đơn.

| Cột | Ý nghĩa |
|---|---|
| `payment_id` | Khóa payment nội bộ. |
| `merchant_id` | Merchant. |
| `order_id` | Đơn theo OMS. Có thể gắn nhầm. |
| `channel_code` | Kênh. |
| `provider_code` | Nhà cung cấp thanh toán. |
| `method_code` | CASH, VIETQR, EWALLET, QR_GATEWAY, CARD, TRANSFER, COD, ESCROW. |
| `provider_txn_id` | Mã giao dịch cổng. |
| `provider_order_ref` | Mã đơn phía cổng. Tin cậy hơn order_id khi hai mã mâu thuẫn. |
| `initiated_at` | Lúc khởi tạo. |
| `completed_at` | Lúc thành công, nếu có. |
| `status` | success, failed, partial, held, pending, collected_by_carrier. |
| `amount_vnd` | Số cổng ghi nhận đã thu từ khách. |
| `fee_vnd` | Phí hoặc tổng khấu trừ cổng đang hiển thị trên payment. |
| `net_vnd` | amount trừ fee trên cùng dòng. |
| `payer_name` | Tên người trả, không dấu. |
| `description` | Diễn giải. |
| `failure_reason` | Lý do lỗi hoặc hold. |

## data/refunds.csv

Hoàn tiền do cổng xác nhận.

| Cột | Ý nghĩa |
|---|---|
| `refund_id` | Khóa hoàn tiền. |
| `payment_id` | Payment gốc. |
| `order_id` | Đơn. |
| `merchant_id` | Merchant. |
| `provider_refund_id` | Mã hoàn phía cổng. |
| `requested_at` | Lúc yêu cầu. |
| `completed_at` | Lúc hoàn xong. |
| `status` | Trạng thái hoàn. |
| `amount_vnd` | Số đã hoàn. |
| `reason_code` | Mã lý do. |
| `reason_text` | Diễn giải. |

## data/cod_shipments.csv

Vận đơn COD trên kênh website.

| Cột | Ý nghĩa |
|---|---|
| `shipment_id` | Khóa vận đơn. |
| `order_id` | Đơn. |
| `merchant_id` | Merchant. |
| `carrier` | GHN, GHTK hoặc JNT. |
| `tracking_no` | Mã vận đơn. |
| `picked_at` | Lúc lấy hàng. |
| `delivered_at` | Lúc giao. |
| `cod_amount_vnd` | Tiền thu hộ. |
| `carrier_fee_vnd` | Phí hãng theo hợp đồng. |
| `expected_remit_date` | Ngày kỳ vọng tiền COD về. |
| `remittance_status` | remitted hoặc pending. |
| `remitted_at` | Lúc nộp tiền nếu đã nộp. |

## data/settlements.csv

Lệnh chi trả theo merchant + nhà cung cấp + ngày.

| Cột | Ý nghĩa |
|---|---|
| `settlement_id` | Khóa lệnh chi. |
| `merchant_id` | Merchant. |
| `provider_code` | Nhà cung cấp. |
| `settlement_date` | Ngày tiền về. |
| `status` | paid. |
| `gross_credit_vnd` | Tổng dòng dương. |
| `gross_debit_vnd` | Trị tuyệt đối các dòng âm. |
| `net_vnd` | Tiền thực chi, bằng báo có nếu là payout. |
| `bank_reference` | Mã đối soát trùng end_to_end_id trên sao kê. |
| `bank_account_no` | Tài khoản nhận. |
| `paid_out_at` | Thời điểm chi. |

## data/settlement_lines.csv

Dòng payout. Không có order_id nội bộ; nối bằng channel_order_ref hoặc provider_txn_id.

| Cột | Ý nghĩa |
|---|---|
| `line_id` | Khóa dòng. |
| `settlement_id` | Lệnh chi. |
| `merchant_id` | Merchant. |
| `provider_code` | Nhà cung cấp. |
| `channel_order_ref` | Mã đơn kênh, đã chuẩn hóa. Trống nếu là chi phí kỳ. |
| `provider_txn_id` | Mã giao dịch cổng. |
| `line_type` | sale, platform_subsidy, commission, payment_fee, withholding, shipping_fee, refund, penalty, adjustment. |
| `amount_vnd` | Dương là cộng cho merchant, âm là trừ. |
| `description` | Diễn giải. |

## data/bank_statement.csv

Sao kê. amount_vnd dương là tiền vào. Không phải mọi dòng đều là doanh thu.

| Cột | Ý nghĩa |
|---|---|
| `statement_line_id` | Khóa dòng sao kê. |
| `merchant_id` | Merchant. |
| `bank_name` | Ngân hàng. |
| `account_no` | Số tài khoản. |
| `booking_date` | Ngày hạch toán ngân hàng. |
| `value_date` | Ngày giá trị. Trong bộ này trùng ngày hạch toán. |
| `amount_vnd` | Dương là tiền vào, âm là tiền ra. |
| `balance_after_vnd` | Số dư sau giao dịch. |
| `counterparty` | Đối tác. |
| `description` | Nội dung. PAYOUT, CHARGEBACK, TRA LAI, PHI DICH VU, BO SUNG VON hoặc nội dung chuyển khoản. |
| `bank_ref` | Mã giao dịch ngân hàng. |
| `end_to_end_id` | Mã nối sang settlement.bank_reference nếu đây là payout. |

## data/bank_accounts.csv

Số dư đầu kỳ 31/08/2026.

| Cột | Ý nghĩa |
|---|---|
| `merchant_id` | Merchant. |
| `bank_name` | Ngân hàng. |
| `account_no` | Số tài khoản. |
| `account_name` | Tên tài khoản. |
| `currency` | VND. |
| `opening_date` | Ngày số dư đầu. |
| `opening_balance_vnd` | Số dư đầu. |

## data/gl_journal.csv

Bút toán merchant đã ghi. Cân đối Nợ/Có theo từng journal_id. Có thể lệch so với sao kê.

| Cột | Ý nghĩa |
|---|---|
| `journal_id` | Một chứng từ cho một đơn. |
| `line_no` | Dòng trong chứng từ. |
| `merchant_id` | Merchant. |
| `order_id` | Đơn. |
| `posted_at` | Lúc ghi sổ. |
| `account_code` | Tài khoản. |
| `debit_vnd` | Nợ. |
| `credit_vnd` | Có. |
| `memo` | Diễn giải bút toán. |

## data/ar_subledger.csv

Sổ chi tiết phải thu theo đơn, suy ra từ nhật ký.

| Cột | Ý nghĩa |
|---|---|
| `merchant_id` | Merchant. |
| `order_id` | Đơn. |
| `invoice_ar_vnd` | Tổng phát sinh Nợ 131. |
| `vat_amount_vnd` | VAT đã ghi Có 3331. |
| `revenue_511_vnd` | Doanh thu đã ghi Có 511. |
| `fee_booked_vnd` | Phí đã ghi 642. |
| `commission_booked_vnd` | Hoa hồng đã ghi 6422. |
| `withholding_booked_vnd` | Khấu trừ đã ghi 811. |
| `shipping_expense_booked_vnd` | Ship shop chịu đã ghi 641. |
| `bank_booked_vnd` | Tiền gửi đã ghi 112. |
| `cash_booked_vnd` | Tiền mặt đã ghi 111. |
| `open_ar_vnd` | Dư Nợ 131 còn lại. |
| `liability_3387_vnd` | Dư Có 3387 phát sinh cho đơn. |
| `updated_at` | Mốc cập nhật sổ. |

## data/cash_drawer_daily.csv

Kiểm quỹ cuối ngày. variance_vnd âm là thiếu so với POS.

| Cột | Ý nghĩa |
|---|---|
| `merchant_id` | Merchant. |
| `business_date` | Ngày bán. |
| `expected_cash_vnd` | Tổng payment tiền mặt trong ngày. |
| `counted_cash_vnd` | Tiền đếm được. |
| `variance_vnd` | Đếm trừ kỳ vọng. Âm là thiếu. |
| `note` | Ghi chú biên bản. |

## data/ops_tickets.csv

Ticket yêu cầu kiểm tra thủ công. Xác nhận tình trạng xử lý từ chứng từ và dữ liệu tiền.

| Cột | Ý nghĩa |
|---|---|
| `ticket_id` | Khóa ticket. |
| `merchant_id` | Merchant. |
| `order_id` | Đơn. |
| `opened_at` | Ngày mở. |
| `updated_at` | Ngày cập nhật. |
| `status` | `open` hoặc `closed` theo phiếu kiểm tra. |
| `priority` | Mức ưu tiên người vận hành gán. |
| `assigned_team` | Đội đang giữ. |
| `symptom` | Nội dung yêu cầu kiểm tra thủ công. |
| `amount_claimed_vnd` | Số tiền yêu cầu. Giá trị 0 nghĩa là chưa ghi số tiền. |
| `latest_note` | Ghi chú mới nhất. |

## reference/merchant_provider_contracts.csv

Hợp đồng phí hiệu lực theo ngày. Nguồn duy nhất để tính phí đúng.

| Cột | Ý nghĩa |
|---|---|
| `contract_id` | Khóa hợp đồng. |
| `merchant_id` | Merchant. |
| `rail_code` | Mã rail dùng nội bộ để chọn biểu. |
| `provider_code` | Nhà cung cấp. |
| `method_code` | Phương thức. |
| `effective_from` | Hiệu lực từ, gồm ngày này. |
| `effective_to` | Hiệu lực đến, gồm ngày này. Rỗng là còn hiệu lực. |
| `percent_bps` | Phí phần trăm trên số khách trả, bps. 110 = 1,10%. |
| `fixed_fee_vnd` | Phí cố định mỗi giao dịch. |
| `commission_bps` | Hoa hồng trên seller_basis. |
| `payment_fee_bps` | Phí thanh toán sàn trên số khách trả. |
| `withholding_bps` | Khoản khấu trừ mô phỏng trên seller_basis. Không phải thuế suất pháp định. |
| `sla_business_days` | Số ngày làm việc của chu kỳ chi. |
| `cutoff_hour` | Giờ cutoff địa phương. Giao dịch từ giờ này trở đi sang ngày gốc hôm sau. |
| `notes` | Chú thích. |

## reference/sla_policies.csv

SLA, giờ cutoff và ân hạn.

| Cột | Ý nghĩa |
|---|---|
| `provider_code` | Nhà cung cấp. |
| `method_code` | Phương thức. |
| `sla_business_days` | SLA. |
| `cutoff_hour_local` | Giờ cutoff. |
| `grace_business_days` | Ân hạn sau ngày payout kỳ vọng. |
| `rule_vi` | Quy tắc tính ngày. |

## reference/chart_of_accounts.csv

Hệ thống tài khoản rút gọn dùng trong sổ.

| Cột | Ý nghĩa |
|---|---|
| `account_code` | Mã tài khoản. |
| `account_name` | Tên tài khoản. |

## reference/root_causes.csv

Bộ mã nguyên nhân mà đội thi được phép dự đoán.

| Cột | Ý nghĩa |
|---|---|
| `root_cause_code` | Mã được phép dự đoán. |
| `is_exception` | 1 nếu phải mở case tại ngày chốt. |
| `difficulty` | Độ khó gợi ý: easy, medium, hard. |
| `loss_stage` | accounting, at_risk, realized, excess, unapplied, allocation, in_transit, none. |
| `default_owner` | Đội nên nhận case. |
| `name_vi` | Tên ngắn. |
| `definition_vi` | Định nghĩa. |
| `default_action_vi` | Hướng xử lý chung, chưa gắn số của từng đơn. |

# Ví dụ có lời giải

Các ví dụ dưới đây được sinh riêng, không nằm trong 2.400 đơn của bộ dữ liệu.
Dùng để hiểu chính sách đối soát. Không tra các mã tạm trong file contest.

## SAMPLE-01 — NONE

- Merchant Siêu Thị Mini Nam (MCH-019), kênh POS, rail CARD_INT.
- GMV 45.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 45.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 1.238đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 43.762đ. Tiền quy về đơn trên payout/sao kê 43.762đ. Exposure 0đ.

## SAMPLE-02 — IN_TRANSIT

- Merchant Denim Dust Studio (MCH-011), kênh WEB, rail CARD_INT.
- GMV 391.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 15.000đ, ship shop chịu 0đ, khách phải trả 406.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 11.165đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 394.835đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 0đ.

## SAMPLE-03 — FEE_NOT_ACCRUED

- Merchant Denim Dust Studio (MCH-011), kênh WEB, rail CARD_DOM.
- GMV 344.000đ, giảm giá shop 33.000đ, trợ giá sàn 0đ, ship khách trả 20.000đ, ship shop chịu 0đ, khách phải trả 331.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 5.826đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 325.174đ. Tiền quy về đơn trên payout/sao kê 325.174đ. Exposure 0đ.

## SAMPLE-04 — FEE_OVERCHARGE

- Merchant Organic Góc Bếp (MCH-018), kênh POS, rail VNPAY.
- GMV 302.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 302.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 2.658đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 299.342đ. Tiền quy về đơn trên payout/sao kê 271.342đ. Exposure 28.000đ.

## SAMPLE-05 — STALE_FEE_SCHEDULE

- Merchant Organic Góc Bếp (MCH-018), kênh WEB, rail MOMO.
- GMV 118.000đ, giảm giá shop 11.000đ, trợ giá sàn 0đ, ship khách trả 30.000đ, ship shop chịu 0đ, khách phải trả 137.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 2.055đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 134.945đ. Tiền quy về đơn trên payout/sao kê 134.945đ. Exposure 0đ.

## SAMPLE-06 — SETTLEMENT_LATE

- Merchant Hương Tóc Studio (MCH-024), kênh WEB, rail VNPAY.
- GMV 347.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 30.000đ, ship shop chịu 0đ, khách phải trả 377.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 3.318đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 373.682đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 373.682đ.

## SAMPLE-07 — REFUND_NOT_SYNCED

- Merchant Thuốc Và Bạn (MCH-028), kênh POS, rail MOMO.
- GMV 238.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 238.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 3.570đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 234.430đ. Tiền quy về đơn trên payout/sao kê -3.570đ. Exposure 0đ.

## SAMPLE-08 — COD_NOT_REMITTED

- Merchant Skincare Tầng 2 (MCH-023), kênh WEB, rail COD.
- GMV 387.000đ, giảm giá shop 31.000đ, trợ giá sàn 0đ, ship khách trả 35.000đ, ship shop chịu 0đ, khách phải trả 391.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 16.865đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 374.135đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 374.135đ.

## SAMPLE-09 — TRANSFER_UNMATCHED

- Merchant Skincare Tầng 2 (MCH-023), kênh WEB, rail TRANSFER.
- GMV 721.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 20.000đ, ship shop chịu 0đ, khách phải trả 741.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 0đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 741.000đ. Tiền quy về đơn trên payout/sao kê 741.000đ. Exposure 0đ.

## SAMPLE-10 — DUPLICATE_CAPTURE

- Merchant Gạo Sạch Quê Nhà (MCH-017), kênh WEB, rail VNPAY.
- GMV 109.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 15.000đ, ship shop chịu 0đ, khách phải trả 124.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 1.091đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 122.909đ. Tiền quy về đơn trên payout/sao kê 245.818đ. Exposure -122.909đ.

## SAMPLE-11 — PARTIAL_PAYMENT

- Merchant Pharma Nhà Xanh (MCH-027), kênh WEB, rail VIETQR.
- GMV 68.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 15.000đ, ship shop chịu 0đ, khách phải trả 83.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 0đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 83.000đ. Tiền quy về đơn trên payout/sao kê 63.000đ. Exposure 20.000đ.

## SAMPLE-12 — PLATFORM_SUBSIDY_MISSING

- Merchant Denim Dust Studio (MCH-011), kênh SHOPEE, rail SHOPEE.
- GMV 304.000đ, giảm giá shop 0đ, trợ giá sàn 30.000đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 274.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 4.110đ, hoa hồng 25.840đ, khấu trừ payout 0đ.
- Net theo hợp đồng 304.050đ. Tiền quy về đơn trên payout/sao kê 304.050đ. Exposure 0đ.

## SAMPLE-13 — COMMISSION_NOT_ACCRUED

- Merchant Cơm Tấm Sài Gòn Xưa (MCH-003), kênh SFOOD, rail SFOOD.
- GMV 382.000đ, giảm giá shop 0đ, trợ giá sàn 30.000đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 352.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 0đ, hoa hồng 74.490đ, khấu trừ payout 0đ.
- Net theo hợp đồng 337.510đ. Tiền quy về đơn trên payout/sao kê 337.510đ. Exposure 0đ.

## SAMPLE-14 — PROVIDER_HOLD

- Merchant Denim Dust Studio (MCH-011), kênh WEB, rail VNPAY.
- GMV 920.000đ, giảm giá shop 72.000đ, trợ giá sàn 0đ, ship khách trả 25.000đ, ship shop chịu 0đ, khách phải trả 873.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 7.682đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 865.318đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 865.318đ.

## SAMPLE-15 — SHIPPING_OMITTED

- Merchant Denim Dust Studio (MCH-011), kênh WEB, rail VNPAY.
- GMV 256.000đ, giảm giá shop 16.000đ, trợ giá sàn 0đ, ship khách trả 20.000đ, ship shop chịu 0đ, khách phải trả 260.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 2.288đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 257.712đ. Tiền quy về đơn trên payout/sao kê 237.712đ. Exposure 20.000đ.

## SAMPLE-16 — CHARGEBACK

- Merchant Siêu Thị Mini Nam (MCH-019), kênh POS, rail CARD_DOM.
- GMV 50.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 50.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 880đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 49.120đ. Tiền quy về đơn trên payout/sao kê -100.880đ. Exposure 150.000đ.

## SAMPLE-17 — CANCEL_NOT_REFUNDED

- Merchant Thuốc Và Bạn (MCH-028), kênh POS, rail MOMO.
- GMV 210.000đ, giảm giá shop 18.000đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 192.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 2.112đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 189.888đ. Tiền quy về đơn trên payout/sao kê 189.888đ. Exposure -189.888đ.

## SAMPLE-18 — FALSE_PAYMENT_SUCCESS

- Merchant Thuốc Và Bạn (MCH-028), kênh POS, rail MOMO.
- GMV 102.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 102.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 1.122đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 100.878đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 102.000đ.

## SAMPLE-19 — CASH_DRAWER_SHORT

- Merchant Mini Mart An Nhiên (MCH-016), kênh POS, rail CASH.
- GMV 605.000đ, giảm giá shop 0đ, trợ giá sàn 0đ, ship khách trả 0đ, ship shop chịu 0đ, khách phải trả 605.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 0đ, hoa hồng 0đ, khấu trừ payout 0đ.
- Net theo hợp đồng 605.000đ. Tiền quy về đơn trên payout/sao kê 0đ. Exposure 20.000đ.

## SAMPLE-20 — WITHHOLDING_NOT_ACCRUED

- Merchant Tã Và Gấu (MCH-034), kênh LAZADA, rail LAZADA.
- GMV 275.000đ, giảm giá shop 11.000đ, trợ giá sàn 40.000đ, ship khách trả 0đ, ship shop chịu 20.000đ, khách phải trả 224.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 3.360đ, hoa hồng 20.592đ, khấu trừ payout 3.960đ.
- Net theo hợp đồng 256.088đ. Tiền quy về đơn trên payout/sao kê 256.088đ. Exposure 0đ.

## SAMPLE-21 — PAYOUT_NETTING

- Merchant Loa Và Cáp (MCH-030), kênh LAZADA, rail LAZADA.
- GMV 1.465.000đ, giảm giá shop 90.000đ, trợ giá sàn 30.000đ, ship khách trả 0đ, ship shop chịu 20.000đ, khách phải trả 1.345.000đ.
- Khấu trừ theo hợp đồng: phí xử lý 20.175đ, hoa hồng 68.750đ, khấu trừ payout 20.625đ.
- Net theo hợp đồng 1.275.450đ. Tiền quy về đơn trên payout/sao kê 1.260.450đ. Exposure 15.000đ.

# Business Requirements Document (BRD)
## Dự án: AI Merchant Revenue Assurance Agent (VPBank Hackathon)

- **Phiên bản:** 1.1 (Cập nhật ngày 15/12/2026 — Đã chốt sau Workshop 14/12 & Đồng bộ Bộ dữ liệu BTC `US-13` / Kiến trúc RevGuard)
- **Người phụ trách (BA):** Huy (phối hợp cùng Mạnh - PO, Hưng - Dev, Ngô - Tester)
- **Ngày chốt dữ liệu tham chiếu:** 02/12/2026 (`Asia/Ho_Chi_Minh`)
- **Hạn nộp dự án:** 23:59 ngày 23/12/2026

---

## 1. Bối cảnh và Vấn đề (Context & Problem Statement)

### 1.1. Bối cảnh nghiệp vụ
Các doanh nghiệp vừa và nhỏ (SME) và hộ kinh doanh tại Việt Nam hiện thu tiền qua nhiều kênh bán hàng và phương thức thanh toán khác nhau: quầy POS (tiền mặt, thẻ, QR), website (VNPAY, MoMo, ZaloPay, OnePay, chuyển khoản ngân hàng, COD qua GHN/GHTK/J&T), và các sàn thương mại điện tử / giao đồ ăn (Shopee, TikTok Shop, Lazada, ShopeeFood, GrabFood).

Mỗi kênh và nhà cung cấp dịch vụ thanh toán (PSP/hãng vận chuyển/sàn) có một sổ theo dõi riêng, chu kỳ quyết toán (SLA), giờ cắt sổ (cutoff hour), và biểu phí khác nhau.

### 1.2. Vấn đề cốt lõi
Cuối ngày hoặc cuối kỳ, kế toán cửa hàng đối mặt với tình trạng:
- Doanh thu trên hệ thống bán hàng (OMS/POS) **không khớp** với tiền thực nhận trên sao kê ngân hàng (`bank_statement`).
- Không phân biệt được phần chênh lệch là:
  1. Phí/hoa hồng/khấu trừ **đúng hợp đồng**,
  2. Tiền đang trên đường về (**còn trong hạn SLA + ân hạn**),
  3. Lỗi hạch toán sổ sách nội bộ (chưa ghi phí, ghi theo biểu phí cũ, quên ghi trợ giá sàn), hay
  4. Tiền bị thất thoát/rủi ro thực sự (cổng thu phí vượt hợp đồng, quá hạn payout, COD chưa nộp, giữ tiền/hold, trừ tiền 2 lần, chargeback, gắn nhầm mã đơn, thiếu quỹ tiền mặt).
- Quy trình đối soát thủ công tốn thời gian, dễ bỏ sót (ví dụ không phát hiện MoMo tăng phí từ 110 bps lên 150 bps từ 15/10/2026), và dễ báo động giả với các khoản tiền còn trong hạn quyết toán.

### 1.3. Lý do VPBank quan tâm
- Thay vì chỉ làm bài toán quản lý hóa đơn/thuế (dễ vướng tư vấn pháp lý và khó đo lường), bài toán **Revenue Assurance** đo được trực tiếp bằng tiền (`open_exposure_vnd`) từ dòng tiền sao kê và lệnh chi (`settlement`).
- Giúp VPBank hiểu rõ điểm đau (pain points) đối soát của SME trên các cổng thị trường, từ đó đề xuất chuyển đổi sang hệ sinh thái thanh toán của VPBank (`MerchantQR`, `POS/SmartPOS`, `SoftPOS`, `EcomPay Gateway`) một cách có căn cứ.

---

## 2. Mục tiêu kinh doanh và Chỉ số đo được (Business Objectives & KPIs)

| Mã mục tiêu | Mục tiêu kinh doanh | Chỉ số đo được (KPI) |
|---|---|---|
| **BO-01** | Tự động hóa việc tính toán quyền lợi cửa hàng theo hợp đồng và phát hiện sai lệch dòng tiền. | - Độ chính xác tính `contractual_net_vnd` và `expected_payout_date`: **100% (50/50 đơn)** trên tập `practice_t2_payouts.csv`.<br>- Thời gian phân tích xong 1 đơn hàng: **≤ 5 giây**; quét toàn bộ 2.400 đơn: **≤ 60 giây**. |
| **BO-02** | Giảm thiểu báo động giả (false positives) và phân loại đúng nguyên nhân gốc rễ. | - 100% các đơn còn trong hạn (`SLA + 1 ngày làm việc ân hạn`) được gắn nhãn `IN_TRANSIT` (`is_exception = 0`).<br>- Gắn đúng 1 trong 22 mã tại `reference/root_causes.csv` kèm bằng chứng dữ liệu cụ thể. |
| **BO-03** | Đảm bảo an toàn tài chính và tuân thủ kiểm soát nội bộ (Human-in-the-loop). | - **0%** hành động tự động hoàn tiền, void giao dịch, hoặc tự ý sửa sổ kế toán.<br>- **100%** đề xuất có giá trị `> 1.000.000 VND` hoặc có tác động sửa sổ sách phải qua phê duyệt cấp 2. |
| **BO-04** | Hỗ trợ tư vấn tối ưu kênh thu tiền và giới thiệu giải pháp VPBank. | - 100% merchant được đánh giá sức khỏe kênh thu tiền và có gợi ý phương án VPBank phù hợp (nêu rõ giả định nếu thiếu biểu phí công bố). |

---

## 3. Phạm vi dự án (Scope)

### 3.1. Trong phạm vi (In Scope)
- Đọc và chuẩn hóa dữ liệu từ 14 bảng dữ liệu nguồn (`data/*.csv` hoặc `revenue_assurance.sqlite`) và 4 bảng tham chiếu (`reference/*.csv`) cho 2.400 đơn của 40 merchant, chốt đến cuối ngày **02/12/2026** (`Asia/Ho_Chi_Minh`).
- Tính số tiền net hợp đồng (`contractual_net_vnd`) và ngày payout kỳ vọng (`expected_payout_date`) theo Phụ lục A và `reconciliation-rules.md`.
- Đối soát đa chiều: Đơn hàng (`sales_orders`) ↔ Thanh toán (`payments`, `refunds`, `cod_shipments`) ↔ Lệnh chi (`settlements`, `settlement_lines`) ↔ Sao kê (`bank_statement`) ↔ Sổ kế toán (`gl_journal`, `ar_subledger`) ↔ Kiểm quỹ (`cash_drawer_daily`).
- Nhận diện và phân loại 22 mã nguyên nhân (`root_causes.csv`), tính `open_exposure_vnd`, chỉ định đội xử lý (`default_owner`) và người duyệt.
- Giao diện web (Dashboard tổng hợp theo merchant, danh sách đơn ngoại lệ, màn hình chi tiết đối soát & duyệt/từ chối đề xuất, màn hình tư vấn kênh VPBank).
- Lưu vết kiểm toán (`audit_log`) cho mọi quyết định duyệt/từ chối của người dùng.
- Trình diễn đầy đủ trên 3 đơn bắt buộc (`ORD-00047`, `ORD-00373`, `ORD-02186`) và góc nhìn 2 cửa hàng (`MCH-018`, `MCH-011`).

### 3.2. Ngoài phạm vi (Out of Scope)
- **Không** trực tiếp gọi API ngân hàng/cổng thanh toán để hoàn tiền (refund), hủy giao dịch (void), hay chuyển khoản thật.
- **Không** tự động ghi bút toán vào hệ thống ERP/kế toán thật (chỉ xuất đề xuất hạch toán chờ kế toán duyệt).
- **Không** thực hiện tư vấn pháp lý thuế, kê khai thuế GTGT/TNDN ngoài phạm vi đối soát hóa đơn và công thức VAT mô phỏng trong hợp đồng sandbox.
- **Không** sử dụng biểu phí thị trường ngoài đời để ghi đè `merchant_provider_contracts.csv`.

---

## 4. Các bên liên quan và Người dùng (Stakeholders & Users)

| Vai trò | Mô tả | Nhu cầu chính |
|---|---|---|
| **VPBank & Ban giám khảo** | Stakeholder / Đơn vị ra đề | Xem giải pháp giải quyết đúng bài toán SME, tính tiền chính xác, an toàn (human approval), có góc nhìn sản phẩm VPBank. |
| **Merchant Finance (Kế toán / Tài chính cửa hàng)** | Người dùng chính (`merchant_finance`) | Biết đơn nào thiếu tiền, đơn nào chỉ sai sổ (chưa ghi phí, hoa hồng, trợ giá, hoàn tiền), và duyệt đề xuất điều chỉnh sổ. |
| **Payment Ops** | Vận hành thanh toán (`payment_ops`) | Xử lý các ca lỗi cổng: thu phí vượt hợp đồng (`FEE_OVERCHARGE`), chậm payout (`SETTLEMENT_LATE`), hold (`PROVIDER_HOLD`), trùng giao dịch (`DUPLICATE_CAPTURE`), chargeback, gắn nhầm đơn. |
| **Carrier Ops / Marketplace Ops** | Vận hành vận chuyển & sàn (`carrier_ops`, `marketplace_ops`) | Đòi tiền COD quá hạn từ GHN/GHTK/JNT (`COD_NOT_REMITTED`), khiếu nại phạt giao hàng sai (`PAYOUT_NETTING`). |
| **Bank Recon / Store Ops** | Đối soát ngân hàng & Cửa hàng (`bank_recon`, `store_ops`) | Khớp báo có không mã đơn (`TRANSFER_UNMATCHED`), xử lý thiếu quỹ tiền mặt cuối ca (`CASH_DRAWER_SHORT`). |
| **Người duyệt cấp 2 (Approver / Manager)** | Quản lý tài chính / Chủ cửa hàng | Phê duyệt hoặc từ chối các đề xuất có giá trị `> 1.000.000 VND` hoặc thay đổi sổ sách. |

---

## 5. Quy trình nghiệp vụ (As-is & To-be)

*(Chi tiết sơ đồ BPMN có swimlane xem tại [bpmn_as_is_to_be.md](diagrams/bpmn_as_is_to_be.md))*

### 5.1. Quy trình hiện tại (As-is)
1. Cuối ngày/cuối tháng, kế toán tải file xuất từ OMS/POS, tải sao kê ngân hàng và file payout từ từng cổng/sàn/đơn vị vận chuyển.
2. Kế toán dùng Excel VLOOKUP thủ công theo mã đơn; gặp khó khi mã OMS có khoảng trắng thừa, cổng gắn nhầm `order_id`, hoặc chuyển khoản không ghi mã đơn.
3. Không đối chiếu từng đơn với bảng hợp đồng hiệu lực theo ngày (dễ bỏ sót đổi phí MoMo từ 15/10/2026) và không tính chính xác ngày làm việc + cutoff hour + lễ 02/09.
4. Dẫn đến: bỏ sót tiền mất, hoặc mất công khiếu nại nhầm các khoản tiền đang trong hạn SLA.

### 5.2. Quy trình đề xuất (To-be)
1. Hệ thống tự động nạp dữ liệu đa nguồn, chuẩn hóa khóa nối (`strip()`, ưu tiên `provider_order_ref`).
2. **Engine đối soát** tính `contractual_net_vnd`, `expected_payout_date`, đối chiếu payout – sao kê – sổ AR/GL – quỹ tiền mặt, gắn mã nguyên nhân và `open_exposure_vnd`.
3. **ML Module** hỗ trợ khớp mờ (fuzzy matching) cho các giao dịch chuyển khoản không mã đơn (`TRANSFER_UNMATCHED`) và chấm điểm rủi ro ưu tiên xử lý.
4. **AI Agent** tổng hợp bằng chứng dữ liệu, sinh giải thích dễ hiểu, đề xuất hành động, đội nhận việc và cấp duyệt cần thiết.
5. **Người duyệt (Human Officer)** xem xét bằng chứng trên UI, nhấn **Approve** hoặc **Reject** (nhập lý do). Hệ thống ghi `audit_log` và cập nhật trạng thái xử lý.

---

## 6. Yêu cầu chức năng (Functional Requirements - FR)

| Mã FR | Tên yêu cầu | Mô tả chi tiết | Nguồn / Liên kết |
|---|---|---|---|
| **FR-01** | Chuẩn hóa & nối dữ liệu đa nguồn | Hệ thống đọc 14 bảng dữ liệu + 4 bảng tham chiếu; thực hiện `strip()` trên `channel_order_ref`; nối `settlements.bank_reference = bank_statement.end_to_end_id`; nối `settlement_lines` theo `provider_txn_id` hoặc `channel_order_ref`; ưu tiên `payments.provider_order_ref` khi mâu thuẫn `payments.order_id`. | `reconciliation-rules.md` |
| **FR-02** | Tính quyền lợi hợp đồng & Ngày payout kỳ vọng | Áp dụng hợp đồng hiệu lực tại ngày giao dịch (`effective_from` ≤ ngày GD ≤ `effective_to`), làm tròn `(số_tiền * bps + 5000) // 10000`. Tính ngày gốc dựa trên `cutoff_hour` và ngày làm việc (T2–T6, trừ lễ `02/09/2026`), cộng `sla_business_days` và 1 ngày làm việc ân hạn (`grace_business_days = 1`). | Phụ lục A, `sla_policies.csv` |
| **FR-03** | Tách dòng phi doanh thu & chi phí kỳ | Tự động tách các dòng sao kê `TRA LAI TIEN GUI`, `PHI DICH VU TAI KHOAN`, `BO SUNG VON LUU DONG` và dòng `adjustment` không có mã đơn (chi phí quảng cáo kỳ) ra khỏi doanh thu từng đơn. | `reconciliation-rules.md` |
| **FR-04** | Đối soát & Phân loại 22 mã nguyên nhân | Phát hiện sai lệch giữa OMS, cổng thanh toán, COD, payout, sao kê, sổ AR/GL và biên bản kiểm quỹ (`cash_drawer_daily.csv` gán cho đơn CASH lớn nhất ngày); gắn đúng 1 trong 22 mã `root_cause_code`, cờ `is_exception` và tính `open_exposure_vnd` (dương = thiếu, âm = thừa). | `root_causes.csv` |
| **FR-05** | Đề xuất hành động & Kiểm soát phê duyệt (Human-in-the-loop) | Sinh đề xuất hành động, chỉ định `default_owner`, và yêu cầu người duyệt xác nhận (`Approve`/`Reject`) trước khi thực hiện. Nếu số tiền đề xuất `> 1.000.000 VND` hoặc có thay đổi sổ sách, bắt buộc gắn cờ yêu cầu người duyệt cấp 2. | `BR-01`, `BR-03`, `README.md` |
| **FR-06** | Giải thích kết quả bằng AI Agent có dẫn chứng | AI Agent nhận JSON kết quả đối soát và sinh giải thích nguyên nhân kèm số liệu/chứng từ gốc (mã payment, mã settlement, dòng sao kê, hợp đồng áp dụng), tuyệt đối không tự bịa số liệu. | `BR-02` |
| **FR-07** | Gợi ý khớp giao dịch chuyển khoản không mã đơn (ML) | Sử dụng mô hình/thuật toán chấm điểm tương đồng (số tiền, thời gian, tên `payer_name` vs `description`) để gợi ý top ứng viên khớp cho các ca `TRANSFER_UNMATCHED`. | `root_causes.csv` |
| **FR-08** | Phân tích sức khỏe cửa hàng & Tư vấn kênh VPBank | Tổng hợp chỉ số theo `merchant_id` (tổng doanh thu, tổng exposure, tỷ lệ ngoại lệ theo kênh/cổng) và đề xuất phương án tối ưu kênh thu tiền; nếu giải pháp tốt nhất không phải VPBank thì nêu phương án VPBank gần nhất (`MerchantQR`, `SmartPOS`, `SoftPOS`, `EcomPay`). | `FOR_TEAMS.md`, `vpbank-merchant-services-snapshot.md` |
| **FR-09** | Quản lý trạng thái & Ghi nhận Audit Log | Cho phép người dùng lọc/xem danh sách case ngoại lệ, xem chi tiết đơn, thực hiện Approve/Reject có ghi chú, và lưu toàn bộ lịch sử thao tác vào bảng `audit_logs`. | `BR-04` |
| **FR-10** | Ẩn danh PII (PII Masking) & Cổng đồng ý (Consent Gate) | Tự động che giấu thông tin cá nhân người mua (`buyer_name`, `buyer_phone`, `buyer_address`, `buyer_account`) trước khi đưa dữ liệu vào LLM; yêu cầu merchant cấp quyền tường minh (`opt-in`) trước khi chia sẻ dữ liệu doanh thu xác thực sang luồng SME Lending của VPBank. | `BR-08`, `BR-10`, `US-03`, `US-08` |

---

## 7. Yêu cầu phi chức năng (Non-Functional Requirements - NFR)

| Mã NFR | Hạng mục | Yêu cầu đo được |
|---|---|---|
| **NFR-01** | **Hiệu năng (Performance)** | Phân tích đơn lẻ (`POST /analyses`) trả kết quả trong **≤ 5 giây**; chạy đối soát hàng loạt 2.400 đơn hoàn thành trong **≤ 60 giây**. |
| **NFR-02** | **Tính giải thích (Explainability)** | 100% kết quả phân tích của Agent phải trích dẫn ít nhất 1 mã chứng từ nguồn (`payment_id`, `settlement_id`, `statement_line_id`, hoặc `contract_id`) và công thức tính cụ thể. |
| **NFR-03** | **Bảo mật, PII Masking & Cô lập dữ liệu (Security & Privacy)** | Truy vấn và ngữ cảnh (context) gửi cho AI Agent phải được lọc chặt chẽ theo `merchant_id` đang xử lý (`ScopedRepository`); **100% PII thô được mask** trước khi gửi LLM và **không** để lộ số tài khoản, tên khách hàng hay nội dung sao kê sang merchant khác. |
| **NFR-04** | **Kiểm toán (Auditability)** | Mọi đề xuất được tạo, mọi thao tác `Approve`/`Reject` phải lưu bất biến (`append-only`) với `timestamp`, `actor_id`, `decision`, `comment`, `approval_level`. |
| **NFR-05** | **Độ tin cậy & Chống ảo giác (Reliability)** | Mọi phép tính tiền và ngày tháng do Python Deterministic Engine thực hiện; LLM chỉ đóng vai trò diễn giải và tổng hợp trên JSON đã xác thực, có JSON Schema validation. |

---

## 8. Quy tắc nghiệp vụ (Business Rules)

Mỗi quy tắc chỉ nói đúng một ý, có mã và ghi rõ nguồn (đã chốt sau Workshop 14/12/2026):

| Mã BR | Quy tắc nghiệp vụ | Nguồn / Ghi chú |
|---|---|---|
| **BR-01** | Mọi đề xuất của Agent (hoàn tiền, void, khiếu nại, ghi sổ, xóa công nợ) chỉ được thực hiện sau khi có người duyệt (`default_owner` hoặc cấp có thẩm quyền) chấp thuận. | Đề bài (Human approval), `reconciliation-rules.md` |
| **BR-02** | Mỗi đề xuất của Agent phải kèm theo lý do giải thích và danh sách chứng từ/dữ liệu nguồn dẫn tới kết luận đó. | Giả định team |
| **BR-03** | Đề xuất có giá trị chênh lệch `> 1.000.000 VND`, liên quan tiền khách hàng (`P0`), hoặc có thay đổi sổ sách kế toán bắt buộc yêu cầu **người duyệt thứ hai** (Maker-Checker 2 lớp); không áp dụng ngưỡng miễn truy thu làm tròn VND. | Đề bài (`README.md` mục 46) + Đã chốt sau Workshop 14/12 |
| **BR-04** | Mọi quyết định duyệt (`Approve`) hoặc từ chối (`Reject`) của người dùng đều phải được ghi nhận vào `audit_log` kèm thời gian và lý do. | Giả định team |
| **BR-05** | Khoản tiền chưa về nhưng vẫn nằm trong hạn (`ngày chốt ≤ expected_payout_date + 1 ngày làm việc`) được phân loại là `IN_TRANSIT` (`is_exception = 0`), không mở case ngoại lệ. | Đề bài, `reconciliation-rules.md` |
| **BR-06** | Thiếu hụt tiền mặt cuối ngày (`cash_drawer_daily.variance_vnd < 0`) được gán toàn bộ cho đơn tiền mặt (`CASH`) có `customer_payable_vnd` lớn nhất trong ngày của merchant đó (nếu bằng nhau thì chọn `order_id` lớn nhất). | `reconciliation-rules.md` |
| **BR-07** | Nếu giao dịch thẻ (`CARD`) không khớp cả biểu phí nội địa (`CARD_DOM`) lẫn quốc tế (`CARD_INT`), hệ thống mặc định dùng biểu phí nội địa để tính exposure và gắn cờ ghi chú đây là giả định. | `reconciliation-rules.md` |
| **BR-08** | Dữ liệu đầu vào của AI Agent bị cô lập theo từng `merchant_id`; nghiêm cấm truy xuất chéo thông tin tài khoản, sao kê, tên khách hàng giữa các merchant. | `FOR_TEAMS.md` (mục An toàn) |
| **BR-09** | Khi một đơn có nhiều dấu hiệu bất thường đồng thời (ví dụ: vừa sai phí vừa chưa ghi sổ), hệ thống chọn 1 mã `root_cause_code` chính theo thứ tự ưu tiên: tiền khách hàng (`P0`) → mất tiền/quá hạn (`P1`) → sai phí/thiếu tiền (`P2`) → lệch sổ kế toán (`P3`) → trong hạn (`P4` / `IN_TRANSIT`). | Đã chốt sau Workshop 14/12 |
| **BR-10** | Dữ liệu PII người mua phải được ẩn danh (`mask`) trước khi truyền cho LLM; tính năng chia sẻ doanh thu xác thực cho SME Lending VPBank bị khóa mặc định và chỉ mở khi merchant cấp quyền (`ConsentScope.SME_LENDING_VERIFIED_REVENUE`). | Đã chốt theo kiến trúc RevGuard (`US-03`, `US-08`) |

---

## 9. Từ điển dữ liệu (Data Dictionary - Tóm tắt các thực thể chính)

*(Chi tiết đầy đủ 14 bảng nguồn + 4 bảng tham chiếu xem tại `docs/data-dictionary.md` trong bộ dữ liệu gốc. Dưới đây là tổng hợp các bảng cốt lõi và bảng mở rộng của hệ thống Agent)*

### 9.1. Dữ liệu nguồn & Tham chiếu chính
| Bảng | Nguồn | Khóa chính | Vai trò trong hệ thống |
|---|---|---|---|
| `merchants` | `data/merchants.csv` | `merchant_id` | Thông tin 40 SME (`business_type`, `vat_registered`, `channels`) |
| `sales_orders` | `data/sales_orders.csv` | `order_id` | 2.400 đơn hàng OMS/POS (`gmv_vnd`, `seller_basis_vnd`, `customer_payable_vnd`, `channel_order_ref`) |
| `payments` | `data/payments.csv` | `payment_id` | Giao dịch tại cổng (`provider_txn_id`, `provider_order_ref`, `status`, `amount_vnd`, `fee_vnd`) |
| `refunds` | `data/refunds.csv` | `refund_id` | Giao dịch hoàn tiền đã được cổng xác nhận |
| `cod_shipments` | `data/cod_shipments.csv` | `shipment_id` | Vận đơn COD (`carrier`, `expected_remit_date`, `remittance_status`) |
| `settlements` | `data/settlements.csv` | `settlement_id` | Lệnh chi trả theo batch (`bank_reference`, `net_vnd`, `settlement_date`) |
| `settlement_lines` | `data/settlement_lines.csv` | `line_id` | Chi tiết dòng payout (`sale`, `platform_subsidy`, `commission`, `payment_fee`, `withholding`, `shipping_fee`, `refund`, `penalty`, `adjustment`) |
| `bank_statement` | `data/bank_statement.csv` | `statement_line_id` | Sao kê ngân hàng (`end_to_end_id`, `amount_vnd`, `description`) |
| `ar_subledger` & `gl_journal` | `data/ar_subledger.csv`, `gl_journal.csv` | `order_id` / `journal_id` | Sổ phải thu và sổ nhật ký kế toán đã ghi |
| `cash_drawer_daily` | `data/cash_drawer_daily.csv` | `(merchant_id, business_date)` | Biên bản kiểm quỹ tiền mặt cuối ngày (`variance_vnd`) |
| `merchant_provider_contracts` | `reference/merchant_provider_contracts.csv` | `contract_id` | Hợp đồng biểu phí hiệu lực theo ngày (`effective_from`, `effective_to`, `percent_bps`, `fixed_fee_vnd`, `sla_business_days`, `cutoff_hour`) |
| `root_causes` | `reference/root_causes.csv` | `root_cause_code` | Bộ 22 mã nguyên nhân chuẩn và `default_owner` |

### 9.2. Bảng dữ liệu mở rộng do hệ thống Agent tạo ra
| Bảng | Khóa chính | Các trường chính |
|---|---|---|
| `reconciliation_results` | `order_id` | `contractual_net_vnd`, `expected_payout_date`, `actual_settled_vnd`, `open_exposure_vnd`, `root_cause_code`, `is_exception`, `evidence_json`, `analyzed_at` |
| `recommendations` | `recommendation_id` | `order_id`, `merchant_id`, `root_cause_code`, `action_summary`, `assigned_team`, `requires_second_approval`, `priority`, `status` (`pending`/`approved`/`rejected`), `ai_explanation` |
| `audit_logs` | `log_id` | `recommendation_id`, `actor_id`, `decision`, `comment`, `approval_level`, `created_at` |

---

## 10. Giả định, Ràng buộc, Rủi ro và Quyết định chốt (Sau Workshop 14/12)

### 10.1. Giả định (Assumptions)
- Các hợp đồng trong `merchant_provider_contracts.csv` là nguồn chân lý duy nhất để tính phí, không bị thay đổi trong kỳ trừ dòng MoMo tăng phí từ 15/10/2026.
- Các khoản `ops_tickets.csv` là sổ tay theo dõi thủ công của vận hành, dùng để tham khảo quy trình chứ không phải đáp án chuẩn (ground truth).
- Khi so sánh giải pháp VPBank (`vpbank-merchant-services-snapshot.md`), do tài liệu không công bố biểu phí/SLA cụ thể của VPBank, mọi con số phí/SLA minh họa đều được đánh dấu rõ là **giả định minh họa**.

### 10.2. Ràng buộc (Constraints)
- Ngày chốt số liệu cố định: **02/12/2026**, múi giờ `Asia/Ho_Chi_Minh`.
- Ngôn ngữ tiền tệ: VND nguyên, làm tròn theo công thức `// 10000` (phí cộng `5000` trước khi chia, VAT làm tròn xuống).

### 10.3. Rủi ro & Biện pháp giảm thiểu
| Rủi ro | Mức độ | Biện pháp giảm thiểu |
|---|---|---|
| AI/LLM tính sai số tiền hoặc cộng sai ngày làm việc | Cao | Tách biệt hoàn toàn: Python Engine tính 100% số liệu & ngày SLA; LLM chỉ diễn giải dựa trên JSON kết quả. |
| Nối nhầm đơn do mã OMS có khoảng trắng hoặc `payments.order_id` sai | Trung bình | Bắt buộc áp dụng rule chuẩn hóa `strip()` và ưu tiên `provider_order_ref` ngay ở bước ETL. |
| Rò rỉ thông tin sao kê/tài khoản sang ngữ cảnh merchant khác | Cao | Áp dụng bộ lọc `merchant_id` ở tầng API và Prompt Guardrail. |

### 10.4. Kết quả chốt các Câu hỏi mở & Giả định (Cập nhật sau Workshop 14/12/2026)
1. **Ngưỡng mức độ & Miễn truy thu (`BR-03`):** Không áp dụng ngưỡng miễn truy thu ngầm (giữ chính xác từng đồng VND nguyên bằng `int`/`Decimal` `ROUND_HALF_UP` theo công thức `(số_tiền * bps + 5000) // 10000` của BTC). Mọi đề xuất có `|open_exposure_vnd| > 1.000.000 VND`, tác động sổ sách (`is_book_change`), hoặc liên quan tiền khách hàng (`P0`) bắt buộc **2 người duyệt riêng biệt (Maker-Checker)**.
2. **Thứ tự ưu tiên khi 1 đơn có nhiều lỗi (`BR-09`):** Chốt thứ tự ưu tiên tuyệt đối: **`P0` (tiền khách hàng / hoàn tiền lỗi / thu trùng) → `P1` (COD quá hạn / mất tiền thực) → `P2` (thu dư phí / short payout) → `P3` (lệch sổ kế toán) → `P4` (`IN_TRANSIT` / `NO_ACTION_WAIT`)**.
3. **So sánh giải pháp VPBank & Consent Gate (`BR-10`):** Mọi biểu phí/SLA minh họa của VPBank đều ghi nhãn rõ **"(giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank)"**, tập trung chứng minh giá trị tích hợp đối soát (`end_to_end_id`, sao kê chuẩn hóa) và cơ chế **Consent Gate** bảo vệ dữ liệu merchant.
4. **Quy tắc ngày lễ Quốc khánh (`02/09/2026`):** Theo `reconciliation-rules.md`, chỉ duy nhất `2026-09-02` là ngày lễ Quốc khánh; ngày `2026-09-03` là ngày làm việc bình thường (đã kiểm chứng trên `ORD-00047`: `02/09 + 7 BD = 14/09` và `ORD-00011`: `01/09 + 7 BD = 11/09`).

---

## 11. Phụ lục (Appendices)

### 11.1. Từ điển thuật ngữ nhanh
- **GMV:** Tổng giá trị hàng hóa niêm yết trước giảm giá.
- **Seller Basis:** `GMV - Giảm giá của shop`.
- **Customer Payable:** `Seller Basis - Trợ giá sàn + Ship khách trả`.
- **Contractual Net:** Số tiền thực tế shop được hưởng theo hợp đồng sau khi trừ phí xử lý, hoa hồng, khấu trừ payout và ship shop chịu (có cộng lại trợ giá sàn nếu hợp đồng/payout ghi nhận).
- **Open Exposure:** Tiền cửa hàng đang bị thiếu (`> 0`) hoặc giữ thừa (`< 0`) tại ngày chốt 02/12/2026. Bằng `0` nếu chỉ sai sổ kế toán.
- **SLA & Grace Days:** Thời hạn thanh toán chuẩn theo ngày làm việc (T2–T6, trừ lễ) cộng thêm 1 ngày làm việc ân hạn.

### 11.2. Kết quả kiểm chứng tính tay 3 đơn Demo bắt buộc & Tập luyện tập 50 đơn (Bộ dữ liệu BTC `US-13`)
1. **`ORD-00047`** (`MCH-018` Organic Góc Bếp, WEB, COD J&T, `CTR-0211`): Khách trả `436.000đ`, phí `17.540đ` → Net hợp đồng `418.460đ`. Đặt ngày lễ `02/09/2026` → ngày gốc `03/09` (ngày làm việc theo `reconciliation-rules.md`) + 7 ngày LV = `14/09` (+1 ân hạn = `15/09`). Thực nhận `0đ` → **`COD_NOT_REMITTED`**, exposure **`+418.460đ`**, giao `carrier_ops`.
2. **`ORD-00373`** (`MCH-011` Denim Dust Studio, WEB, VNPAY, `CTR-0121`): Khách trả `931.000đ`, phí `8.193đ` → Net hợp đồng `922.807đ`. Payout `STL-00203` ngày `15/09/2026` về 2 giao dịch (`TXN-000362` & `TXN-000363`), tổng nhận `1.845.614đ` (`BNK-000512`) → **`DUPLICATE_CAPTURE`**, exposure **`-922.807đ`**, giao `payment_ops` (chờ duyệt hoàn tiền).
3. **`ORD-02186`** (`MCH-018` Organic Góc Bếp, WEB, COD GHTK, `CTR-0210`): Khách trả `134.000đ`, phí `13.010đ` → Net hợp đồng `120.990đ`. Đặt T7 `21/11/2026` → ngày gốc T2 `23/11` + 7 ngày LV = `02/12` (+1 ân hạn = `03/12`). Chốt `02/12` chưa quá hạn → **`IN_TRANSIT`** (`is_exception = 0`), exposure **`0đ`**.
4. **Tập luyện tập `practice_set/practice_t2_payouts.csv` (50 đơn) & Đối soát COD BTC:** Đã chạy kiểm chứng bằng thuật toán xác định Python (`int` / `ROUND_HALF_UP`, lịch lễ `02/09`, `0% float`) đạt **50/50 (100%) khớp tuyệt đối** cả `contractual_net_vnd` lẫn `expected_payout_date`, **145/145** đơn đã thu COD khớp `cod_shipments.expected_remit_date`, và quét 2.400 đơn BTC không lỗi trong `< 0.1 giây`.
5. **Ghi chú đồng bộ môi trường Sandbox (`data/seed.py`) & Bộ dữ liệu BTC (`US-13`):** Lõi tính toán (`forecast/` & `evaluate/`) đã được kiểm chứng **27/27 unit test PASS** và **40/40 test tích hợp `US-01..08` PASS** (khớp 5/5 đơn hero sandbox và 50/50 tập luyện tập BTC). Trước mốc Sprint 2 (21/12), toàn đội thống nhất dùng bộ dữ liệu BTC (`US-13`) làm nguồn trình diễn chính thức cho video nộp bài.

### 11.3. Bảng truy vết yêu cầu (Requirements Traceability Matrix)

| Mã BR | Mã FR | User Story (BA) | Thẻ Trello / Module Code | Test Case & File Kiểm thử (`tests/`) | Mô tả kiểm tra (Verification) |
|---|---|---|---|---|---|
| `BR-05` | `FR-01`, `FR-02` | `US-01`, `US-02` | `US-01`, `US-02`, `US-04` (`forecast/`), `US-13` | `TC-01a`, `TC-02a` (`tests/test_forecast_evaluate.py`, `tests/test_schemas.py`, `tests/test_data_layer.py`) | Kiểm tra 0% `float`, tính đúng `contractual_net_vnd` & `expected_payout_date` (50/50 `practice_t2_payouts.csv`, `ORD-00047` ngày lễ `02/09`, `ORD-02186` `IN_TRANSIT`). |
| `BR-06`, `BR-07`, `BR-09` | `FR-03`, `FR-04` | `US-03`, `US-04` | `US-03` (`analyze/`), `US-05` (`evaluate/`) | `TC-03a`, `TC-04a` (`tests/test_identity_graph.py`, `tests/test_forecast_evaluate.py`) | Nối chuẩn khóa lệch/khoảng trắng, phân loại ngoại lệ theo đúng thứ tự ưu tiên `P0→P4`, tách dòng phi doanh thu và gán thiếu quỹ tiền mặt. |
| `BR-01`, `BR-03` | `FR-05` | `US-05`, `US-06` | `US-05` (`evaluate/`), `US-08` (`api/`) | `TC-05a`, `TC-05b` (`tests/test_schemas.py`, `tests/test_forecast_evaluate.py`, `tests/test_agent_api.py`) | Đảm bảo Agent KHÔNG tự gọi hoàn tiền/ghi sổ; đơn `> 1.000.000 VND`, `P0` hoặc sửa sổ bật `requires_two_approvers = True` và yêu cầu 2 người duyệt khác nhau. |
| `BR-02`, `BR-08`, `BR-10` | `FR-06`, `FR-10` | `US-07` | `US-03` (`analyze/pii_masker.py`, `tenant_guard.py`), `US-06` (`agent/`, `prompt/`) | `TC-06a`, `TC-06b` (`tests/test_security_isolation.py`, `tests/test_agent_api.py`) | Kiểm tra 0% rò rỉ dữ liệu giữa các merchant, 0% PII thô vào LLM, trích dẫn `source_record_ids` (Evidence-or-Abstain) và phản hồi `≤ 5s`. |
| `BR-02` | `FR-07` | `US-08` | `US-03` (`analyze/identity_graph.py`) | `TC-07a` (`tests/test_identity_graph.py`) | Kiểm tra khớp mờ (normalized memo / amount-window) gợi ý đúng ứng viên cho các giao dịch thiếu/lệch mã đơn. |
| `BR-02`, `BR-10` | `FR-08`, `FR-10` | `US-09` | `US-07` (`recommend/vpbank_fit.py`), `US-08` (`api/`) | `TC-08a` (`tests/test_agent_api.py`) | Kiểm tra báo cáo tổng hợp cửa hàng (`MCH-018`, `MCH-011`), tư vấn kênh VPBank kèm ghi chú giả định và Consent Gate cho SME Lending. |
| `BR-04` | `FR-09` | `US-10` | `US-02` (`data/database.py`), `US-08` (`api/`) | `TC-09a`, `TC-09b` (`tests/test_data_layer.py`, `tests/test_agent_api.py`) | Kiểm tra `audit_log` khóa cứng `append-only` (trigger cấm UPDATE/DELETE) và ghi nhận đầy đủ thao tác `Approve`/`Reject`/`Close`. |

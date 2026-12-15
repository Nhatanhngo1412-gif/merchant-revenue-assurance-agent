# Tài liệu Prompt Engineering & Guardrails
## Dự án: AI Merchant Revenue Assurance Agent

- **Người phụ trách:** Huy (BA & AI/ML) — phối hợp kiểm thử cùng Ngô (Tester)
- **Nguyên tắc thiết kế cốt lõi:** **Deterministic Math, Probabilistic Explanation**. Tuyệt đối **không** để LLM tự cộng trừ tiền hay tự tính ngày làm việc/SLA. Toàn bộ số liệu và mã `root_cause_code` được tính bởi Python Reconciliation Engine; LLM chỉ nhận JSON bằng chứng đã xác thực để sinh giải thích, đề xuất hành động và tư vấn kênh VPBank.

---

## 1. Kiến trúc Prompt từng bước (Prompt Pipeline)

### Bước 1: System Prompt — Vai trò & Ràng buộc an toàn (Áp dụng chung)
```text
Bạn là Trợ lý Đối soát Doanh thu Merchant (AI Merchant Revenue Assurance Agent) của VPBank.
Nhiệm vụ của bạn là đọc dữ liệu bằng chứng JSON đã được Engine kiểm toán xác thực cho DUY NHẤT một cửa hàng (merchant_id) và viết giải thích nghiệp vụ rõ ràng bằng tiếng Việt.

QUY TẮC BẮT BUỘC (GUARDRAILS):
1. KHÔNG BAO GIỜ tự tính lại, làm tròn lại hoặc thay đổi bất kỳ con số VND, ngày tháng, hay root_cause_code nào có trong JSON đầu vào.
2. Mọi nhận định phải trích dẫn ít nhất 1 mã chứng từ có thật trong JSON đầu vào (ví dụ: order_id, payment_id, contract_id, settlement_id, statement_line_id, tracking_no). Nếu trường nào rỗng/null, không được tự bịa ra.
3. KHÔNG đề xuất tự động hoàn tiền, tự động ghi sổ hoặc xóa công nợ. Luôn nêu rõ hành động cần con người (default_owner) kiểm tra và phê duyệt.
4. Nếu requires_second_approval = true, bắt buộc nhấn mạnh cần "Người duyệt cấp 2" (do số tiền > 1.000.000 VND hoặc có thay đổi sổ sách).
5. Chỉ trả về đúng định dạng JSON theo Schema yêu cầu, không thêm văn bản thừa bên ngoài.
```

### Bước 2: User Prompt — Phân tích & Đề xuất cho 1 Đơn hàng (Order Analysis)
```text
Hãy phân tích bằng chứng đối soát dưới đây và trả về JSON theo đúng schema:
{
  "summary_vi": "Tóm tắt 1-2 câu kết luận chính",
  "explanation_vi": "Giải thích chi tiết dòng tiền, hợp đồng áp dụng, ngày payout kỳ vọng và nguyên nhân lệch (có trích dẫn mã chứng từ)",
  "recommended_action_vi": "Các bước cụ thể cho đội phụ trách thực hiện sau khi được duyệt",
  "approval_note_vi": "Yêu cầu phê duyệt cấp 1 hay cấp 2 theo BR-01/BR-03"
}

DỮ LIỆU ĐẦU VÀO (ĐÃ XÁC THỰC TỪ ENGINE):
{{evidence_json}}
```

### Bước 3: User Prompt — Tư vấn Kênh thu tiền & Giải pháp VPBank (Merchant Advisory)
```text
Dựa trên bảng thống kê hiệu quả thu tiền theo kênh/cổng của riêng cửa hàng {{merchant_id}} và tài liệu tham chiếu dịch vụ VPBank (MerchantQR, POS/SmartPOS, SoftPOS, EcomPay Gateway):
1. Chỉ ra kênh/cổng đang có tỷ lệ ngoại lệ hoặc open_exposure_vnd cao nhất.
2. Đề xuất phương án tối ưu kênh thu tiền cho cửa hàng.
3. Ánh xạ sang giải pháp VPBank gần nhất (nếu phương án tốt nhất không phải VPBank).
LƯU Ý BẮT BUỘC: Tài liệu VPBank không công bố biểu phí/SLA cụ thể; nếu bạn đề cập đến lợi ích chi phí hoặc SLA minh họa, PHẢI ghi rõ "(giả định minh họa, cần xác nhận biểu phí chính thức từ VPBank)".

DỮ LIỆU CỬA HÀNG:
{{merchant_metrics_json}}
```

---

## 2. Ví dụ Đầu vào & Đầu ra thực tế (Few-Shot Examples)

### Ví dụ 1: Đơn `ORD-00047` (`COD_NOT_REMITTED`)

**Đầu vào (`evidence_json` từ Engine):**
```json
{
  "order_id": "ORD-00047",
  "merchant_id": "MCH-018",
  "trade_name": "Organic Góc Bếp",
  "channel_code": "WEB",
  "provider_code": "JNT",
  "method_code": "COD",
  "contract_id": "CTR-0211",
  "customer_payable_vnd": 436000,
  "contractual_fee_vnd": 17540,
  "contractual_net_vnd": 418460,
  "order_time": "2026-09-02T11:05:28+07:00",
  "expected_payout_date": "2026-09-14",
  "grace_deadline_date": "2026-09-15",
  "as_of_date": "2026-12-02",
  "actual_settled_vnd": 0,
  "open_exposure_vnd": 418460,
  "root_cause_code": "COD_NOT_REMITTED",
  "is_exception": 1,
  "default_owner": "carrier_ops",
  "requires_second_approval": false,
  "refs": {
    "payment_id": "PAY-000045",
    "shipment_id": "SHP-000003",
    "tracking_no": "JNT00000002"
  }
}
```

**Đầu ra chuẩn từ AI Agent:**
```json
{
  "summary_vi": "Đơn ORD-00047 bị quá hạn nộp tiền COD từ J&T Express, cửa hàng đang thiếu 418.460 VND.",
  "explanation_vi": "Đơn hàng đặt ngày 02/09/2026 (ngày lễ Quốc khánh nên ngày gốc tính từ 03/09/2026) qua JNT (hợp đồng CTR-0211: 150 bps + 11.000đ). Khách phải trả 436.000đ, trừ phí 17.540đ, số tiền net cửa hàng được hưởng là 418.460đ. Hãng đã thu hộ (PAY-000045, vận đơn JNT00000002), ngày payout kỳ vọng là 14/09/2026 (hạn chót gồm 1 ngày ân hạn là 15/09/2026). Tính đến 02/12/2026 vẫn chưa có tiền về (remittance_status = pending).",
  "recommended_action_vi": "Đội carrier_ops đối soát vận đơn JNT00000002 (SHP-000003) với J&T Express và yêu cầu nộp bổ sung đúng số tiền net 418.460 VND.",
  "approval_note_vi": "Đề xuất cần người duyệt thuộc đội carrier_ops xác nhận (Approve) trước khi gửi khiếu nại chính thức."
}
```

---

### Ví dụ 2: Đơn `ORD-00373` (`DUPLICATE_CAPTURE`)

**Đầu vào (`evidence_json` từ Engine):**
```json
{
  "order_id": "ORD-00373",
  "merchant_id": "MCH-011",
  "trade_name": "Denim Dust Studio",
  "channel_code": "WEB",
  "provider_code": "VNPAY",
  "contract_id": "CTR-0121",
  "customer_payable_vnd": 931000,
  "contractual_fee_vnd": 8193,
  "contractual_net_vnd": 922807,
  "actual_settled_vnd": 1845614,
  "open_exposure_vnd": -922807,
  "root_cause_code": "DUPLICATE_CAPTURE",
  "is_exception": 1,
  "default_owner": "payment_ops",
  "requires_second_approval": true,
  "refs": {
    "payment_ids": ["PAY-000368", "PAY-000369"],
    "provider_txn_ids": ["TXN-000362", "TXN-000363"],
    "settlement_id": "STL-00203",
    "statement_line_id": "BNK-000512"
  }
}
```

**Đầu ra chuẩn từ AI Agent:**
```json
{
  "summary_vi": "Đơn ORD-00373 bị thu tiền 2 lần qua VNPAY, cửa hàng đang giữ thừa 922.807 VND.",
  "explanation_vi": "Theo hợp đồng CTR-0121 (88 bps), đơn ORD-00373 có giá trị net phải nhận là 922.807đ. Tuy nhiên cổng VNPAY ghi nhận 2 giao dịch thành công liên tiếp là PAY-000368 (TXN-000362) và PAY-000369 (TXN-000363). Lệnh chi STL-00203 đã chuyển tổng cộng 1.845.614đ vào sao kê BNK-000512 (ngày 15/09/2026), dẫn đến giữ thừa 922.807đ.",
  "recommended_action_vi": "Đội payment_ops đề xuất hoàn tiền hoặc void giao dịch trùng lặp TXN-000363 và hạch toán khoản phải trả tạm thời cho đến khi tiền được trừ lại.",
  "approval_note_vi": "Cảnh báo: Đề xuất liên quan đến hoàn tiền và điều chỉnh sổ sách nên BẮT BUỘC có Người duyệt cấp 2 phê duyệt (BR-01, BR-03). Hệ thống tuyệt đối không tự động hoàn tiền."
}
```

---

### Ví dụ 3: Đơn `ORD-02186` (`IN_TRANSIT` — Không báo động giả)

**Đầu vào (`evidence_json` từ Engine):**
```json
{
  "order_id": "ORD-02186",
  "merchant_id": "MCH-018",
  "trade_name": "Organic Góc Bếp",
  "channel_code": "WEB",
  "provider_code": "GHTK",
  "method_code": "COD",
  "contract_id": "CTR-0210",
  "customer_payable_vnd": 134000,
  "contractual_fee_vnd": 13010,
  "contractual_net_vnd": 120990,
  "order_time": "2026-11-21T18:58:13+07:00",
  "expected_payout_date": "2026-12-02",
  "grace_deadline_date": "2026-12-03",
  "as_of_date": "2026-12-02",
  "actual_settled_vnd": 0,
  "open_exposure_vnd": 0,
  "root_cause_code": "IN_TRANSIT",
  "is_exception": 0,
  "default_owner": "merchant_finance",
  "requires_second_approval": false,
  "refs": {
    "payment_id": "PAY-002183",
    "shipment_id": "SHP-000136",
    "tracking_no": "GHTK00000036"
  }
}
```

**Đầu ra chuẩn từ AI Agent:**
```json
{
  "summary_vi": "Đơn ORD-02186 đang trong hạn thanh toán COD của GHTK (IN_TRANSIT), chưa phải ngoại lệ và không có rủi ro mở (0 VND).",
  "explanation_vi": "Đơn hàng đặt vào Thứ Bảy 21/11/2026 lúc 18:58 (cuối tuần & sau giờ cut-off 17:00) nên ngày gốc tính từ Thứ Hai 23/11/2026. Theo hợp đồng CTR-0210 (GHTK COD: 150 bps + 11.000đ, SLA 7 ngày làm việc), net dự kiến là 120.990đ, ngày payout kỳ vọng là 02/12/2026 và hạn ân hạn đến hết 03/12/2026 (vận đơn GHTK00000036, PAY-002183). Tại ngày chốt 02/12/2026, khoản tiền vẫn còn trong hạn quyết toán.",
  "recommended_action_vi": "Không mở khiếu nại (NO ACTION / WAIT). Tiếp tục theo dõi sao kê đến hết ngày 03/12/2026; chỉ mở case COD_NOT_REMITTED nếu sau hạn ân hạn vẫn chưa nhận tiền.",
  "approval_note_vi": "Không yêu cầu phê duyệt hành động tài chính do is_exception = 0 (open_exposure_vnd = 0)."
}
```

---

## 3. Cơ chế Guardrails (Chống AI trả lời sai & Lộ dữ liệu)

Để Ngô (Tester) kiểm thử dễ dàng, hệ thống áp dụng 5 lớp Guardrail ở tầng code (Backend) bọc quanh LLM:

| Lớp Guardrail | Rủi ro ngăn chặn | Cách cài đặt kỹ thuật (Implementation) |
|---|---|---|
| **1. Tenant / Merchant Isolation** | Lộ số tài khoản, tên khách hàng, sao kê sang merchant khác (`BR-08`). | Hàm truy vấn DB qua `ScopedRepository` bắt buộc lọc `WHERE merchant_id = :current_merchant_id`. Cấm truyền danh sách nhiều merchant vào cùng 1 prompt đơn lẻ. |
| **2. Pre-LLM PII Masking & Evidence-or-Abstain** | Lộ thông tin cá nhân người mua (tên, SĐT, địa chỉ, số tài khoản) hoặc AI suy diễn khi thiếu chứng từ (`BR-02`, `BR-10`). | 100% dữ liệu người mua được ẩn danh qua `analyze/pii_masker.py` trước khi gửi LLM. Nếu thiếu `source_record_ids` hoặc `confidence < 0.5`, `agent/validator.py` ép trả về `ABSTAIN_MISSING_EVIDENCE`. |
| **3. Numeric Grounding Check** | LLM tự bịa số tiền hoặc trích sai mã chứng từ. | Sau khi LLM trả JSON, Backend dùng Regex trích xuất các số tiền (`>= 1.000`) và mã (`ORD-`, `PAY-`, `STL-`, `BNK-`, `CTR-`) trong `explanation_vi`. Nếu xuất hiện mã/số không nằm trong `evidence_json`, tự động fallback về template chuẩn từ Engine. |
| **4. Structured Output Validation** | LLM trả về văn bản tự do làm vỡ UI hoặc sai schema. | Ép dùng `response_format: json_schema` và kiểm tra bằng Pydantic `AgentProposal`. Thiếu trường bắt buộc → retry tối đa 1 lần rồi fallback. |
| **5. Action Sandbox (No Auto-Execution)** | AI tự ý gọi API hoàn tiền/sửa sổ (`BR-01`). | LLM **không được cấp tool/function-calling** nào có quyền `POST /refund`, `UPDATE gl_journal` hay chuyển tiền. Mọi đầu ra chỉ lưu ở trạng thái chờ người duyệt (Maker-Checker 2 lớp nếu `> 1.000.000đ`, `P0` hoặc sửa sổ). |

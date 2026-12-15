# RevGuard UI — US-09: Sức khỏe cửa hàng & Tư vấn kênh VPBank

Giao diện tĩnh (HTML/CSS/JS thuần, không cần Node/build) phục vụ user story **US-09** (`FR-08`, `TC-08a`).

## Chạy demo

```bash
pip install -r requirements.txt
python -m data.seed              # tạo data/app.db: 40 merchant / 2.400 đơn demo
uvicorn api.main:app --reload
```

> Chỉ cần chạy `python -m data.seed` một lần (hoặc khi muốn reset dữ liệu demo).

Mở `http://127.0.0.1:8000/` (tự chuyển hướng về `/ui/`) hoặc chọn nhanh merchant:

- `http://127.0.0.1:8000/ui/?merchant=MCH-018`
- `http://127.0.0.1:8000/ui/?merchant=MCH-011`

> Nếu mở file `ui/index.html` trực tiếp bằng `file://`, truyền thêm `?api=http://127.0.0.1:8000`
> hoặc chạy qua FastAPI để tránh lỗi CORS/đường dẫn tương đối.

## API sử dụng

| Method | Endpoint | Mục đích |
|---|---|---|
| `GET` | `/merchants` | Danh sách merchant tối giản cho bộ chọn (không chứa số tiền/PII) |
| `GET` | `/merchants/{merchant_id}/advisory?as_of=YYYY-MM-DD` | Báo cáo sức khỏe theo `channel_code` / `provider_code` + khuyến nghị VPBank |
| `GET` | `/merchants/{merchant_id}/consent` | Trạng thái Consent Gate (dùng gián tiếp qua báo cáo) |
| `POST` | `/merchants/{merchant_id}/consent` | Bật/tắt `VPBANK_PRODUCT_FIT` hoặc `SME_LENDING_VERIFIED_REVENUE` (có audit log) |

## Nội dung màn hình

1. **Header merchant**: tên cửa hàng, loại hình, archetype, tài khoản VPBank đã mask, ngày chốt số liệu.
2. **KPI**: GMV, exposure đang mở (tách đang thiếu `+` / giữ thừa `−`), số ca ngoại lệ & `IN_TRANSIT`,
   net hợp đồng/thực nhận, phí theo hợp đồng, kênh rủi ro nhất.
3. **Biểu đồ & bảng theo kênh (`channel_code`)**: GMV, tỷ trọng, net hợp đồng, thực nhận, exposure mở,
   số ca ngoại lệ + mã nguyên nhân, tỷ lệ lỗi.
4. **Bảng theo cổng (`provider_code`)**: `provider_code` / `provider_name` / kênh, số đơn, GMV, tỷ trọng,
   ngoại lệ, tỷ lệ lỗi, exposure mở.
5. **Khuyến nghị kênh thu tiền & giải pháp VPBank**: sản phẩm ưu tiên (`MerchantQR`, `POS / SmartPOS`,
   `SoftPOS`, `EcomPay`), lý do theo số liệu, đề xuất theo từng kênh kèm sản phẩm VPBank tương ứng.
6. **Minh bạch giả định**: tách rõ phần biểu phí VPBank đã công bố (hiệu lực 01/08/2026) và phần
   SLA/tiết kiệm chi phí/phí quốc tế sau 26/11/2026 là **giả định minh họa, cần VPBank xác nhận**.
7. **Consent Gate**: trạng thái `VPBANK_PRODUCT_FIT` và `SME_LENDING_VERIFIED_REVENUE`; doanh thu xác thực
   cho SME Lending chỉ hiển thị khi merchant đã opt-in (cùng công thức với `/rm/portfolio`).

## Kiểm thử

```bash
pytest -v tests/test_us09_merchant_health.py
```

Các test bao phủ `TC-08a`: tổng hợp theo kênh/cổng cho `MCH-018` & `MCH-011`, ánh xạ VPBank kèm ghi chú
giả định, Consent Gate cho SME Lending, cô lập tenant và việc phục vụ trang `/ui/`.

# AI Merchant Revenue Assurance Agent — VPBank Hack4biz 2026

Đối soát và đảm bảo doanh thu merchant: phân tích giao dịch, phát hiện chênh lệch, dự báo doanh thu và đề xuất hành động cho VPBank.

> Trạng thái: đang phát triển · Hạn nộp: **23:59 ngày 23/12/2026** · Code freeze: **22:00 ngày 22/12/2026**

## 1. Giới thiệu

VPBank cần một agent có khả năng:

- Đọc dữ liệu giao dịch và hợp đồng merchant.
- Đối soát doanh thu, phát hiện giao dịch thiếu/sai/lệch làm tròn VND.
- Dự báo doanh thu kỳ vọng theo điều khoản hợp đồng.
- Đề xuất hành động xử lý cho đội vận hành.

Mục tiêu của dự án là trả lời đúng, có bằng chứng và giải thích được cho từng đơn demo.

## 2. Kiến trúc

~~~text
Người dùng / UI
       │
   api/ (FastAPI)
       │
  agent/ (điều phối LLM + tool)
   ├── analyze/    phân tích giao dịch, phát hiện bất thường
   ├── forecast/   dự báo doanh thu
   ├── evaluate/   đối soát, tính chênh lệch
   ├── recommend/  gợi ý hành động
   └── prompt/     prompt templates
       │
   data/            dữ liệu mẫu & dữ liệu merchant
~~~

| Thư mục | Vai trò |
|---|---|
| agent/ | Điều phối agent, tool calling |
| analyze/ | Phân tích giao dịch, bất thường |
| forecast/ | Dự báo doanh thu |
| evaluate/ | Đối soát, làm tròn VND |
| recommend/ | Đề xuất hành động |
| api/ | Backend API |
| ui/ | Giao diện người dùng |
| prompt/ | Prompt templates |
| docs/ | Tài liệu dự án |
| tests/ | Unit test và test tích hợp |

## 3. Cài đặt và chạy (Test Web & API trên máy local)

Stack: **Python 3.11+ · FastAPI · SQLite (`./data/app.db`) · UI tĩnh 5 tab phục vụ trực tiếp qua FastAPI**.

### Cách 1 — Cài đặt & chạy nhanh trong 1 phút

~~~bash
git clone https://github.com/Nhatanhngo1412-gif/merchant-revenue-assurance-agent.git
cd merchant-revenue-assurance-agent
git switch develop
git pull origin develop

python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Windows CMD: .venv\Scripts\activate.bat
# macOS / Linux: source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Không cần điền OPENAI_API_KEY vẫn chạy & test đầy đủ được (agent tự fallback xác định)

# Bắt buộc chạy seed trước khi bật web lần đầu (tạo 40 merchants / 2,400 orders)
python -m data.seed
uvicorn api.main:app --reload
~~~

Mở trình duyệt vào: **`http://127.0.0.1:8000/`** (tự chuyển hướng sang `/ui/`).

### Checklist bấm test nhanh 5 tab trên Web

1. **Tab `Bank RM`:** Chọn `MCH-018` (`Tạp hóa Minh Anh`), kiểm tra khối `SME Lending (Verified Revenue)` mặc định hiển thị **`Đã khóa`**.
2. **Tab `Consent & Audit`:** Bật công tắc `SME_LENDING_VERIFIED_REVENUE` cho `MCH-018` → quay lại `Bank RM` xác nhận khối SME Lending mở khóa ngay; bấm `Export Evidence Pack (JSON)` cho `ORD-00047`.
3. **Tab `Upload CSV`:** Bấm `Nạp file mẫu (sample_upload.csv)` → kiểm tra nạp đơn thành công và ghi thêm sự kiện vào Audit Log.
4. **Tab `Sức khỏe & Command`:** Kiểm tra phân tích theo `channel_code`, gợi ý `VPBank Fit` (`MCH-018 → MerchantQR + SoftPOS`, `MCH-011 → EcomPay`) và nút `Kiểm tra Dashboard API`.
5. **Tab `Phê duyệt / Từ chối`:** Trong `Hàng đợi ngoại lệ`, tạo đề xuất cho `ORD-00047` hoặc `ORD-00373` → bấm **Approve lần 1** (chuyển trạng thái `Chờ người duyệt 2`) → đổi tên `Người duyệt` ở góc trên phải rồi bấm **Approve lần 2** → nhập mã chứng từ đóng ca → kiểm tra toàn bộ lịch sử ghi vào bảng `Nhật ký kiểm toán`.

## 4. Biến môi trường

Sao chép `.env.example` thành `.env` và điền giá trị. Không commit file `.env`.

| Biến | Mô tả |
|---|---|
| `APP_ENV` | Môi trường chạy: development / staging / production |
| `APP_PORT` | Cổng API |
| `LLM_PROVIDER` | Nhà cung cấp LLM |
| `OPENAI_API_KEY` | API key LLM (để trống trong `.env.example`) |
| `DATABASE_URL` | Chuỗi kết nối database |
| `VPBANK_API_BASE_URL` | Endpoint sandbox VPBank |
| `VPBANK_CLIENT_ID` / `VPBANK_CLIENT_SECRET` | Thông tin xác thực sandbox |

## 5. Testing

Cách chạy toàn bộ test (bao gồm 4 Gate E2E):

~~~bash
python -m data.seed
python -m unittest discover -s tests -v
# Hoặc chạy với pytest (sau pip install -r requirements.txt):
pytest -v
~~~

- **Tổng hợp kiểm thử:** `53/53` test PASS (`test_schemas`, `test_data_layer`, `test_identity_graph`, `test_security_isolation`, `test_forecast_evaluate`, `test_agent_api`, `test_us09_merchant_health`, `test_us10_approval_audit`, `test_gates_e2e`), gồm kiểm định **`50/50` tập `dataset/practice_set/practice_t2_payouts.csv`** của BTC và `0` rò rỉ PII / chéo merchant.
- **UI tích hợp (5 tab):** `uvicorn api.main:app --reload` → mở `http://127.0.0.1:8000/` (`Bank RM`, `Consent & Audit`, `Upload CSV`, `Sức khỏe & Command Center`, `Phê duyệt / Từ chối`).

Kết quả trên 5 đơn sandbox (`SANDBOX_AS_OF_DATE = 2026-12-02`):

| Mã đơn | Merchant | Kịch bản | Phân loại & Ưu tiên | Chênh lệch (VND) | Trạng thái |
|---|---|---|---|---:|---|
| `ORD-00047` | `MCH-018` | COD quá hạn 72 ngày | `COD_NOT_REMITTED` · `P1` (2 approvers) | `2,413,250 ₫` | ✅ PASS |
| `ORD-00373` | `MCH-011` | Refund lỗi gateway, giữ thừa | `REFUND_NOT_SYNCED` · `P0` (2 approvers, SLA 24h) | `1,890,000 ₫` | ✅ PASS |
| `ORD-02186` | `MCH-018` | Giao dịch 18:45 sau cut-off 17:00 | `NO_ACTION_WAIT` · `P4` | `0 ₫` | ✅ PASS |
| `ORD-00412` | `MCH-018` | Thẻ nội địa chạy nhầm rail quốc tế | `FEE_ABOVE_CONTRACT` · `P2` | `182,400 ₫` | ✅ PASS |
| `ORD-00509` | `MCH-018` | Tiền đã về bank, sổ phụ còn treo | `BOOK_VS_PAYOUT` · `P3` (2 approvers) | `64,000 ₫` | ✅ PASS |

## 6. Quy trình làm việc

- Nhánh chung: `main` (bản nộp) và `develop` (gộp hằng ngày).
- Mỗi việc tạo nhánh `feature/US-XX-...`, `fix/US-XX-...`, `docs/...` hoặc `hotfix/...` từ `develop`.
- Commit theo Conventional Commits, có mã thẻ Trello (`Refs: US-XX`).
- Mở Pull Request vào `develop`, cần 1 approval, dùng **Squash and merge**, xóa nhánh sau khi merge.
- Chi tiết: [CONTRIBUTING.md](CONTRIBUTING.md).

## 7. Thành viên

> Bài tập ngày 1: mỗi thành viên mở PR thêm họ tên và GitHub username vào bảng dưới đây.

| # | Họ tên | GitHub | Vai trò |
|---|---|---|---|
| 1 | Ngô Đình Nhật Anh | [@Nhatanhngo1412-gif](https://github.com/Nhatanhngo1412-gif) | Git master |
| 2 | Nguyễn Lê Gia Huy | [@NH07D3V](https://github.com/NH07D3V) | Business analyst |
| 3 | Phan Văn Mạnh | [@manhcot](https://github.com/manhcot) | Product Owner |
| 4 | Nguyễn Việt Hưng | [@VietHungDev07](https://github.com/VietHungDev07) | Dev |
| 5 | Nguyễn Đăng Khoa | [@Khoahehe0001](https://github.com/Khoahehe0001) | Project Manager |
| 6 | Trịnh Khang Huy | [@RedR25](https://github.com/RedR25) | Mentor |

---

Deadline nộp bài: **23:59 ngày 23/12/2026**. Tag `v1.0.0` trên `main` và ghi commit hash vào bài nộp.
# HACK4BIZ 

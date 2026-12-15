# RevGuard — Kịch bản Demo (< 5 phút)

> Thời lượng mục tiêu: **4 phút 30 giây** · Ngày dữ liệu sandbox: `2026-12-02`
> Khởi chạy trước khi demo:
> ```powershell
> python -m data.seed
> uvicorn api.main:app --port 8000
> python -m http.server 8080 --bind 127.0.0.1
> ```
> Mở UI tại: `http://127.0.0.1:8080/ui/`

---

## 1. Mở đầu & Command Center (0:00 – 0:45)
- Mở tab **Command Center**, chọn `MCH-018` (`Tạp hóa Minh Anh`), bấm **Kiểm tra Dashboard API**.
- Chốt KPI tổng quan: tỷ lệ khớp lệnh (`match_rate_pct`), tổng `open_exposure_vnd` và hàng đợi ưu tiên `P0/P1` đứng đầu.

## 2. Hero Case 1 — `ORD-00047` (COD quá hạn 72 ngày, duyệt 2 lớp) (0:45 – 1:45)
- Điều tra đơn `ORD-00047` (`MCH-018`):
  - Doanh thu hợp đồng: `2,450,000 + 35,000 - 71,750 = 2,413,250đ` (`StrictInt`, không dùng `float`).
  - Phân loại: `COD_NOT_REMITTED` · Mức ưu tiên `P1` · Exposure `2,413,250đ` > ngưỡng `1,000,000đ` → bắt buộc **2 lớp duyệt (Maker-Checker)**.
- Thao tác: Người duyệt 1 bấm Approve → hệ thống giữ trạng thái chờ người duyệt 2; Người duyệt 2 bấm Approve → mở khóa bước đóng case (chỉ cho đóng khi có `proof_ref`).

## 3. Hero Case 2 — `ORD-00373` (Refund lỗi, `P0` SLA 24h) (1:45 – 2:25)
- Chuyển sang `MCH-011` (`Shop An Nhiên Online`), kiểm tra `ORD-00373`:
  - Refund lỗi ở gateway, merchant giữ thừa `1,890,000đ` → `REFUND_NOT_SYNCED`, mức **`P0`**, **SLA 24h**, bắt buộc 2 approvers.

## 4. Hero Case 3 — `ORD-02186` (Sau cut-off 17:00 → `NO_ACTION_WAIT`) (2:25 – 2:55)
- Kiểm tra `ORD-02186` (`MCH-018`): giao dịch lúc `18:45` ngày `01/12` (sau giờ cut-off `17:00`), vẫn trong hạn thanh toán T+1.
- Hệ thống trả **`NO_ACTION_WAIT`**, mức `P4`, **`0đ` exposure** → không đòi nhầm merchant (giữ false-chase rate ≤ 2%).

## 5. Consent Gate & Bank RM SME Lending (2:55 – 3:55)
- Mở tab **Bank RM**:
  - Chỉ vào bảng 40 merchant: cột **VPBank Fit** gợi ý `MCH-018` → `MerchantQR + SoftPOS`, `MCH-011` → `EcomPay` (biểu phí hiệu lực `01/08/2026`).
  - Thẻ **SME Lending (Verified Revenue)** của `MCH-018` đang ở trạng thái **Đã khóa** (`Chưa bật Consent SME_LENDING_VERIFIED_REVENUE`).
- Bấm **Cấp quyền** → sang **Consent & Audit**, bật công tắc **`SME_LENDING_VERIFIED_REVENUE`** cho `MCH-018`.
- Quay lại **Bank RM**: thẻ **SME Lending** lập tức **mở khóa**, hiển thị doanh thu xác thực (`425,904,350 ₫`) và tài khoản `VPB-****1018`.

## 6. Audit Trail, Evidence Pack & Upload CSV (3:55 – 4:35)
- Sang **Consent & Audit**:
  - Chỉ bảng **Nhật ký Kiểm toán (Append-only)** vừa ghi nhận event `consent_granted` (trigger SQLite khóa cứng chỉ cho `INSERT`), lọc theo `order_id` / người duyệt.
  - Nhập `ORD-00047` → bấm **Export Evidence Pack (JSON)** để tải gói bằng chứng đã mask PII.
- Sang **Upload CSV**:
  - Bấm **Nạp file mẫu (`sample_upload.csv`)** cho hộ kinh doanh chưa có API → nạp 3 đơn (`ingested_count: 3`) và ghi audit tự động.

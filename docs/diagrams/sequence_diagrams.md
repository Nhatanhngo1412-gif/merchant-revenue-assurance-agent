# Sơ đồ Tuần tự (Sequence Diagrams)

Các sơ đồ viết bằng **Mermaid** để đặt trực tiếp trong repository (GitHub tự động render thành hình) và thống nhất luồng gọi API với **Hưng (Dev)**.

---

## 1. Luồng phân tích đơn lẻ & Phê duyệt (Analyze + Human-in-the-loop)

*(Bám sát khung gợi ý trong Hướng dẫn BA và mở rộng thêm bước kiểm tra Engine, AI Explain và Dual Approval)*

```mermaid
sequenceDiagram
    actor Officer as Người duyệt (Officer)
    participant UI as Giao diện Web (React/Next)
    participant API as Backend API (FastAPI)
    participant Engine as Reconciliation Engine
    participant Agent as AI Agent (LLM + Guardrails)
    participant DB as Cơ sở dữ liệu (SQLite/Postgres)

    Officer->>UI: Chọn đơn (VD: ORD-00047 hoặc ORD-00373)
    UI->>API: POST /api/v1/analyses {order_id}
    API->>DB: Truy vấn đơn, payment, cod, settlement, bank, ar, contract (lọc theo merchant_id)
    DB-->>API: Trả về dữ liệu thô của 1 merchant
    API->>Engine: Chạy đối soát chuẩn hóa (strip, SLA, phí, exposure)
    Engine-->>API: Kết quả số học chuẩn xác (JSON Evidence)
    API->>Agent: Gửi JSON Evidence để sinh giải thích & đề xuất (Cô lập merchant_id)
    Agent-->>API: Trả về Structured JSON (reason, action, owner, requires_2nd_approval)
    API->>DB: Lưu recommendation (status = pending)
    API-->>UI: Hiển thị kết quả, bằng chứng & nút Approve/Reject (≤ 5 giây)

    Officer->>UI: Kiểm tra bằng chứng & bấm Approve hoặc Reject (kèm ghi chú)
    UI->>API: POST /api/v1/recommendations/{id}/decision {decision, comment, actor_id}
    API->>DB: Kiểm tra quyền duyệt (cấp 1 / cấp 2 nếu > 1.000.000đ hoặc sửa sổ)
    API->>DB: Cập nhật status recommendation & Ghi Audit Log (append-only)
    DB-->>API: Xác nhận đã lưu
    API-->>UI: Thông báo thành công & hiển thị trạng thái mới
```

---

## 2. Luồng quét hàng loạt & Khớp mờ ML (Batch Scan + Smart Matching)

```mermaid
sequenceDiagram
    actor User as Kế toán / Vận hành
    participant UI as Giao diện Web
    participant API as Backend API
    participant Engine as Reconciliation Engine
    participant ML as ML Matching & Risk Scorer
    participant DB as Cơ sở dữ liệu

    User->>UI: Bấm "Quét đối soát toàn bộ" (hoặc lọc theo Merchant MCH-018)
    UI->>API: POST /api/v1/reconcile/batch {merchant_id?}
    API->>DB: Tải danh sách sales_orders & bảng liên quan
    DB-->>API: Dữ liệu 2.400 đơn
    API->>Engine: Đối soát toàn bộ & phân loại 22 mã root_cause
    Engine-->>API: Danh sách kết quả + các ca TRANSFER_UNMATCHED
    API->>ML: Chấm điểm tương đồng (số tiền, ngày, tên) cho TRANSFER_UNMATCHED & Risk Score
    ML-->>API: Top 3 ứng viên sao kê + Priority Score
    API->>DB: Lưu hàng loạt reconciliation_results
    API-->>UI: Trả về bảng tổng hợp KPI & danh sách ngoại lệ (≤ 60 giây)
```

---

## 3. Luồng Tư vấn Kênh thu tiền & Giải pháp VPBank (Merchant Advisory)

```mermaid
sequenceDiagram
    actor Owner as Chủ cửa hàng / Quản lý
    participant UI as Giao diện Web
    participant API as Backend API
    participant Engine as Aggregator (Theo Merchant)
    participant Agent as AI Advisory Agent
    participant DB as Cơ sở dữ liệu

    Owner->>UI: Mở tab "Tư vấn kênh VPBank" cho MCH-018 / MCH-011
    UI->>API: GET /api/v1/merchants/{merchant_id}/advisory
    API->>DB: Lấy thống kê phí, exposure, tỷ lệ lỗi theo từng channel/provider
    DB-->>API: Số liệu tổng hợp của riêng merchant_id
    API->>Engine: Tính toán kênh hiệu quả nhất vs kênh rủi ro cao nhất
    Engine-->>API: Metrics theo kênh (JSON)
    API->>Agent: Sinh tư vấn tối ưu kênh + ánh xạ VPBank (MerchantQR, SmartPOS, SoftPOS, EcomPay)
    Agent-->>API: Báo cáo tư vấn (ghi rõ giả định nếu thiếu biểu phí VPBank)
    API-->>UI: Hiển thị bảng so sánh & khuyến nghị chuyển đổi
```

---

## 4. Bảng ánh xạ Endpoint (BA OpenAPI Spec ↔ FastAPI `api/main.py` thực tế ở `US-08`)

Để đảm bảo truy vết đồng nhất giữa thiết kế nghiệp vụ (`docs/api_spec/openapi.yaml`) và mã nguồn Backend (`api/main.py`):

| Nghiệp vụ | Endpoint chuẩn BA ban đầu | Endpoint thực tế trên FastAPI (`api/main.py` — `US-08`) |
|---|---|---|
| Kiểm tra sức khỏe API & danh sách 8 read-only tools | *(mở rộng)* | `GET /health` |
| Tổng quan KPI & danh sách ngoại lệ cửa hàng | `POST /api/v1/reconcile/batch` | `GET /merchants/{merchant_id}/dashboard` |
| Chi tiết chứng từ 1 đơn hàng | `GET /api/v1/orders/{order_id}` | `GET /merchants/{merchant_id}/orders/{order_id}` |
| Phân tích đơn lẻ bằng Engine + AI Agent | `POST /api/v1/analyses` | `POST /merchants/{merchant_id}/orders/{order_id}/investigate` |
| Phê duyệt / Từ chối đề xuất (Maker-Checker 2 lớp) | `POST /api/v1/recommendations/{id}/decision` | `POST /merchants/{merchant_id}/approvals/{approval_id}/approve` |
| Đóng case kèm mã chứng từ đối chiếu | *(mở rộng)* | `POST /merchants/{merchant_id}/approvals/{approval_id}/close` |
| Nhật ký kiểm toán bất biến (`append-only`) | `GET /api/v1/audit-logs` | `GET /merchants/{merchant_id}/audit` |
| Xem & cập nhật Consent Gate (SME Lending) | *(mở rộng)* | `GET /merchants/{merchant_id}/consent` & `POST /merchants/{merchant_id}/consent` |
| Tư vấn kênh VPBank & Danh mục 40 cửa hàng (RM) | `GET /api/v1/merchants/{merchant_id}/advisory` | `GET /rm/portfolio` |
| Nạp file `.csv` / `.xlsx` của merchant | *(mở rộng)* | `POST /merchants/{merchant_id}/ingest/upload` |


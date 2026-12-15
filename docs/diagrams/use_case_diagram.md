# Sơ đồ Use Case (Use Case Diagram)

Sơ đồ mô tả các tác nhân (Actors) và các ca sử dụng (Use Cases) của hệ thống **AI Merchant Revenue Assurance Agent**. Có thể dùng sơ đồ này để vẽ lại trên `draw.io` theo chuẩn UML Use Case.

```mermaid
flowchart LR
    %% Actors
    Acc(["Kế toán (merchant_finance)"])
    Ops(["Vận hành (payment_ops / carrier_ops / bank_recon)"])
    Mgr(["Người duyệt cấp 2 (Manager)"])
    Owner(["Chủ cửa hàng (Merchant Owner)"])
    AI(["AI Agent & ML Engine"])

    subgraph System["AI Merchant Revenue Assurance System"]
        UC1["UC-01: Nạp & Chuẩn hóa dữ liệu đa nguồn"]
        UC2["UC-02: Chạy đối soát & Phân loại 22 nguyên nhân"]
        UC3["UC-03: Xem bằng chứng & Giải thích từ AI"]
        UC4["UC-04: Khớp mờ chuyển khoản (ML Matching)"]
        UC5["UC-05: Duyệt / Từ chối đề xuất & Ghi Audit Log"]
        UC6["UC-06: Xem Dashboard & Tư vấn kênh VPBank"]
    end

    Acc --> UC2
    Acc --> UC3
    Acc --> UC5

    Ops --> UC2
    Ops --> UC3
    Ops --> UC4
    Ops --> UC5

    Mgr -->|"Duyệt >1M VND / Sửa sổ"| UC5
    Owner --> UC6

    UC1 -.->|"<<include>>"| UC2
    UC2 -.->|"<<extend>>"| UC4
    UC3 --> AI
    UC4 --> AI
    UC6 --> AI
```

---

## Chi tiết phân quyền theo Use Case

| Use Case | Kế toán (`merchant_finance`) | Payment/Carrier/Bank Ops | Người duyệt cấp 2 | Chủ cửa hàng |
|---|:---:|:---:|:---:|:---:|
| **UC-01** Nạp & Chuẩn hóa dữ liệu | Xem | Xem | - | - |
| **UC-02** Chạy đối soát | Chạy & Xem | Chạy & Xem | Xem | Xem |
| **UC-03** Xem bằng chứng & Giải thích AI | Xem | Xem | Xem | Xem |
| **UC-04** Khớp mờ chuyển khoản (ML) | Xem | Thao tác (`bank_recon`) | Duyệt | - |
| **UC-05** Approve / Reject đề xuất | Duyệt cấp 1 | Duyệt cấp 1 | Duyệt cấp 2 (`>1M` / sửa sổ) | - |
| **UC-06** Dashboard & Tư vấn VPBank | Xem | Xem | Xem | Xem |

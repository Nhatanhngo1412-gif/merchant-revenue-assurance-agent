# Sơ đồ Thực thể Liên kết (ERD - Mermaid)

Sơ đồ tóm tắt quan hệ giữa các bảng dữ liệu chính trong dataset và 3 bảng mở rộng của hệ thống Agent (`reconciliation_results`, `recommendations`, `audit_logs`). File DBML chi tiết đầy đủ cột nằm tại [erd_data_model.dbml](erd_data_model.dbml).

```mermaid
erDiagram
    MERCHANTS ||--o{ SALES_ORDERS : has
    MERCHANTS ||--o{ MERCHANT_PROVIDER_CONTRACTS : signs
    MERCHANTS ||--o{ BANK_STATEMENT : owns
    MERCHANTS ||--o{ CASH_DRAWER_DAILY : checks

    SALES_ORDERS ||--o{ ORDER_LINES : contains
    SALES_ORDERS ||--o{ PAYMENTS : paid_via
    SALES_ORDERS ||--o{ REFUNDS : refunded_by
    SALES_ORDERS ||--o| COD_SHIPMENTS : shipped_via
    SALES_ORDERS ||--|| AR_SUBLEDGER : booked_in
    SALES_ORDERS ||--|| RECONCILIATION_RESULTS : evaluated_to
    SALES_ORDERS ||--o{ RECOMMENDATIONS : generates

    SETTLEMENTS ||--o{ SETTLEMENT_LINES : includes
    SETTLEMENTS ||--o| BANK_STATEMENT : matched_by_bank_ref

    ROOT_CAUSES ||--o{ RECONCILIATION_RESULTS : classifies
    RECOMMENDATIONS ||--o{ AUDIT_LOGS : tracked_by
```

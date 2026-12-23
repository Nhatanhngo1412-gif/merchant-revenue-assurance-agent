# Tầng Truy cập Dữ liệu & Cô lập Tenant (`repositories`)

Chứa `base_repository.py` ép buộc kiểm tra phạm vi `merchant_id` (`HTTP 403` + ghi nhật ký vi phạm khi đọc chéo) và `domain_repositories.py` cho Merchants, Orders, Approvals, Consents, Audit Log.

## Thành phần trong thư mục

- `base_repository.py`
- `domain_repositories.py`

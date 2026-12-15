# RevGuard UI — US-10: Phê duyệt / Từ chối & Nhật ký kiểm toán

Giao diện tĩnh (HTML/CSS/JS thuần, không cần Node/build) phục vụ user story **US-10**
(`FR-09`, `BR-04`, `TC-09a`, `TC-09b`).

## Chạy demo

```bash
pip install -r requirements.txt
python -m data.seed              # tạo data/app.db: 40 merchant / 2.400 đơn demo
uvicorn api.main:app --reload
```

Mở `http://127.0.0.1:8000/` (tự chuyển hướng về `/ui/`) hoặc:

- `http://127.0.0.1:8000/ui/?merchant=MCH-018`
- `http://127.0.0.1:8000/ui/?merchant=MCH-011`

> Nếu mở file `ui/index.html` trực tiếp bằng `file://`, truyền thêm `?api=http://127.0.0.1:8000`
> hoặc chạy qua FastAPI để tránh lỗi CORS/đường dẫn tương đối.

## Kịch bản demo gợi ý

1. Nhập **tên người duyệt (Officer)** ở thanh trên cùng (bắt buộc, ví dụ `Nguyen Van A`).
2. Ở **Hàng đợi ngoại lệ** bên phải, chọn `ORD-00047` (MCH-018) và bấm **+ Tạo đề xuất**
   → đề xuất `PENDING` cần **2 người duyệt** xuất hiện ở cột trái.
3. Bấm **Approve** với `Nguyen Van A` → trạng thái cập nhật ngay thành `AWAITING_SECOND_APPROVER`.
4. Đổi tên người duyệt sang `Tran Thi B`, bấm **Approve** → `APPROVED`.
5. Nhập mã chứng từ (ví dụ `VPB-CLAIM-20261215-047`) và bấm **Đóng case kèm bằng chứng** → `CLOSED`.
6. Thử **Reject** trên `ORD-00412` khi để trống ghi chú → UI chặn và yêu cầu lý do; nhập lý do → `REJECTED`.
7. Xem **Nhật ký kiểm toán bất biến** bên dưới: tab *Lịch sử quyết định* (Thời gian, Mã đề xuất,
   Đơn hàng, Người thực hiện, Cấp duyệt, Quyết định, Ghi chú) và tab *Toàn bộ sự kiện audit*.

## Endpoint sử dụng

| Method | Endpoint | Mục đích |
|---|---|---|
| `GET` | `/merchants` | Danh sách merchant tối giản cho bộ chọn |
| `GET` | `/merchants/{merchant_id}/dashboard` | Hàng đợi ngoại lệ để tạo đề xuất |
| `POST` | `/merchants/{merchant_id}/orders/{order_id}/investigate` | Engine + AI Agent tạo đề xuất có bằng chứng + bản ghi duyệt |
| `GET` | `/merchants/{merchant_id}/approvals` | Danh sách đề xuất kèm snapshot đề xuất, đơn hàng, lịch sử quyết định |
| `GET` | `/merchants/{merchant_id}/approvals/{approval_id}` | Chi tiết 1 đề xuất + lịch sử quyết định |
| `POST` | `/merchants/{merchant_id}/approvals/{approval_id}/approve` | `Approve` / `Reject` (Reject bắt buộc `note`; Maker-Checker 2 lớp) |
| `POST` | `/merchants/{merchant_id}/approvals/{approval_id}/close` | Đóng case kèm `proof_ref` sau khi `APPROVED` |
| `GET` | `/merchants/{merchant_id}/audit` | Audit log bất biến (`append-only`) |

## Thay đổi backend đi kèm

- `approvals.proposal_json`: lưu snapshot đề xuất tại thời điểm tạo approval (có migration
  `ALTER TABLE` tự động trong `init_db` cho DB cũ).
- `RejectReasonRequiredError` → HTTP `400` khi `decision=reject` nhưng `note` rỗng.
- Audit payload của mọi quyết định `approve` / `reject` / `close` có đủ:
  `actor_id`, `decision`, `comment`, `approver_slot`, `timestamp`, `status`
  (giữ thêm `note` để tương thích ngược).
- Bảng `audit_log` giữ nguyên trigger SQLite cấm `UPDATE` / `DELETE` (append-only).

## Kiểm thử

```bash
pytest -v tests/test_us10_approval_audit.py
```

Bao phủ `TC-09a` (audit log bất biến, trigger chặn sửa/xóa) và `TC-09b`
(ghi nhận đầy đủ Approve/Reject/Close với `actor_id`, `decision`, `comment`, `timestamp`;
Maker-Checker 2 lớp; reject bắt buộc lý do; UI `/ui/` được phục vụ).

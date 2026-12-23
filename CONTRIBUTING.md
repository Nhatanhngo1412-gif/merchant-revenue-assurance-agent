# Hướng dẫn làm việc với Git

Tài liệu này áp dụng cho cả team. Mục tiêu: `main` luôn chạy được, mọi thay đổi đi qua Pull Request (PR) có người review, lịch sử code dễ đọc.

## 1. Mô hình nhánh

| Nhánh | Dùng để | Tạo từ | Gộp vào |
|---|---|---|---|
| `main` | Bản ổn định, bản nộp | — | — |
| `develop` | Gộp code hằng ngày | `main` | `main` cuối sprint |
| `feature/US-XX-...` | Làm một user story | `develop` | `develop` qua PR |
| `fix/US-XX-...` | Sửa lỗi | `develop` | `develop` qua PR |
| `docs/...` | Viết tài liệu | `develop` | `develop` qua PR |
| `hotfix/...` | Lỗi gấp trên bản ổn định | `main` | `main` và `develop` |

Đặt tên nhánh: chữ thường, nối bằng gạch ngang, có mã thẻ Trello.

## 2. Quy trình làm một việc

~~~bash
# 1. Về develop và lấy code mới nhất
git switch develop
git pull

# 2. Tạo nhánh riêng
git switch -c feature/US-07-forecast-engine

# 3. Sửa code, xem thay đổi rồi commit
git status
git add .
git commit -m "feat(forecast): tính doanh thu kỳ vọng theo hợp đồng"

# 4. Đẩy nhánh lên GitHub và mở PR
git push -u origin feature/US-07-forecast-engine

# 5. Nếu develop có code mới trong lúc đang làm
git pull origin develop
~~~

Mở PR vào `develop`:
1. Tiêu đề giống commit message.
2. Mô tả: làm gì, cách test, link thẻ Trello, ảnh chụp nếu có giao diện.
3. Người review kiểm tra: chạy được ở máy mình, đúng acceptance criteria, có test, không lộ secret.
4. Đủ 1 approval: bấm **Squash and merge**, sau đó xóa nhánh.

Review trong vòng 24 giờ. PR nằm lâu là lý do chính gây merge conflict.

## 3. Commit message (Conventional Commits)

~~~
<type>(<scope>): <làm gì, ngắn gọn, tối đa 72 ký tự>

<vì sao thay đổi (không bắt buộc)>

Refs: US-07
~~~

| Type | Khi nào dùng | Ví dụ |
|---|---|---|
| `feat` | Thêm tính năng | `feat(forecast): tính doanh thu kỳ vọng theo hợp đồng` |
| `fix` | Sửa lỗi | `fix(evaluate): sửa làm tròn VND khi so chênh lệch` |
| `test` | Thêm hoặc sửa test | `test(agent): thêm case cho ORD-00373` |
| `docs` | Tài liệu | `docs(readme): thêm mục Testing` |
| `refactor` | Sắp xếp lại code, không đổi chức năng | `refactor(api): tách service Evaluate` |
| `chore`, `ci` | Cấu hình, công cụ | `chore: thêm .env.example` |

Scope là phần code bị sửa: `backend`, `frontend`, `deployment`, `prompt`, `docs`.

Mỗi commit chỉ làm một việc. Không bao giờ commit secret (API key, file `.env`); chỉ commit `.env.example` không có giá trị thật.

## 4. Xử lý merge conflict

~~~bash
git switch develop
git pull
git switch feature/US-07-forecast-engine
git merge develop
# sửa các file conflict, bỏ marker <<<<<<< ======= >>>>>>>
git add <file-đã-sửa>
git commit
git push
~~~

Nếu không chắc, nhờ Git master xử lý cùng.

## 5. Phát hành và nộp bài

- Cuối Sprint 1: gộp `develop` vào `main`, tag `v0.1.0`.
- Cuối Sprint 2: gộp `develop` vào `main`, tag `v0.2.0`.
- Code freeze 22:00 ngày 22/12/2026: sau mốc này chỉ nhận `fix` và `docs`.
- Ngày 23/12/2026: tag `v1.0.0` trên `main`, tạo GitHub Release, ghi commit hash vào bài nộp.
- Không push gì sau 23:59 ngày 23/12/2026.

## 6. Checklist trước khi mở PR

- [ ] Nhánh đặt đúng tên, tạo từ `develop`.
- [ ] Chạy được ở máy local.
- [ ] Có test cho thay đổi.
- [ ] Không có secret trong diff.
- [ ] Commit theo Conventional Commits, có `Refs: US-XX`.
- [ ] Đã pull `develop` mới nhất.

# Phân hệ Nạp Bảng kê & Bộ dữ liệu BTC (`features/ingest`)

Cho phép tải tệp mẫu, nạp thư mục 13+ bảng CSV/SQLite của BTC hoặc bảng kê Excel/CSV đơn lẻ để đối soát số nguyên VND trực tiếp.

## Thành phần trong thư mục

- `api.ts` — Gọi API `/ingest`, `/ingest-bundle`, `/uploaded-orders` và tải tệp mẫu `.xlsx`/`.csv`.
- `hooks.ts` — React Query mutations cho nạp file, nạp thư mục BTC và dọn dữ liệu thử.
- `types.ts` — Zod schemas & inferred types cho response nạp dữ liệu.
- `components/` — Thành phần UI cục bộ (`IngestDropzoneCard.tsx`).
- `pages/` — Route chuyển hướng gọn (`/ingest` → `/` quy trình 4 bước thống nhất).

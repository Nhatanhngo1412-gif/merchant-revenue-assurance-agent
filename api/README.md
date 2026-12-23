# Vercel Serverless Adapter (`api/`)

Điểm vào Python serverless để Vercel phục vụ trực tiếp toàn bộ ứng dụng **FastAPI (`backend/main.py`)** chung tên miền với giao diện React + Vite (`frontend/dist`).

- `index.py`: nạp `backend/` vào `sys.path`, chuyển SQLite mặc định sang `/tmp/revguard.db` (tương thích filesystem chỉ đọc của Vercel Functions) và export biến ASGI `app`.

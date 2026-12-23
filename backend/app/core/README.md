# Hạ tầng Kết nối & Ngoại lệ Cốt lõi (`core`)

Chứa `client.py` (`DatabaseClient` hỗ trợ SQLite/PostgreSQL/Cloudflare D1 + `LLMHttpClient` chuẩn OpenAI Function Calling) và `exceptions.py` (ánh xạ lỗi miền sang HTTP 403/404/409/422/502).

## Thành phần trong thư mục

- `client.py`
- `exceptions.py`

# Gói Ứng dụng Cốt lõi (`backend/app`)

Tổ chức các tầng nghiệp vụ tách biệt: `api/v1` (HTTP routes & schemas), `config` (pydantic-settings), `core` (DB/LLM client pools & exceptions), `models`, `repositories` (Tenant Guard), `services` (Toán VND & Agent) và `dependencies.py`.

## Thành phần trong thư mục

- `__init__.py`
- `api`
- `config`
- `core`
- `dependencies.py`
- `models`
- `repositories`
- `services`

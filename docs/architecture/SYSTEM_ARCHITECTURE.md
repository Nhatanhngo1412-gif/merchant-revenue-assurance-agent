# Kiến trúc Hệ thống Phân tầng & Triển khai Edge (`SYSTEM_ARCHITECTURE.md`)

Tài liệu đặc tả kiến trúc kỹ thuật của **RevGuard — VPBank AI Merchant Revenue Assurance Agent**.

---

## 1. Phân tầng Trách nhiệm (Clean Layered Architecture)

### Backend (`backend/app/`)
- **`api/v1/`**: Tầng giao tiếp HTTP thuần túy, xác thực đầu vào/đầu ra qua `schemas/req` và `schemas/res`, không chứa logic tính toán nghiệp vụ.
- **`services/`**: Chứa toàn bộ bộ máy toán hợp đồng số nguyên VND (`contract_math.py`), trình biên dịch đối soát 22 nhóm nguyên nhân (`dataset_compiler.py`), bộ điều phối Agent gọi 8 công cụ chỉ đọc (`agent_service.py` + `prompt_registry.py`), quy trình phê duyệt 2 cấp (`approval_service.py`), quản trị Consent (`governance_service.py`) và bộ đọc CSV/XLSX pure-Python (`ingest_service.py`).
- **`repositories/`**: Kế thừa `BaseRepository` với chốt chặn `enforce_tenant_scope` bắt buộc gắn `WHERE merchant_id = ?` và tự động ghi biên bản vi phạm vào `audit_log` khi có truy cập chéo.
- **`core/client.py`**: Hồ kết nối đa driver (`DatabaseClient`) chạy đồng nhất trên **PostgreSQL 16** (Docker Compose), **SQLite WAL** (Local/CI), và **Cloudflare D1** (Edge Serverless), cùng `LLMHttpClient` tương thích chuẩn OpenAI `/chat/completions` + `tools`.

### Frontend (`frontend/src/`)
- **`providers/`**: Cây Dependency Injection (`QueryClientProvider`, `ThemeProvider`, `I18nProvider`, `SessionProvider`, `AgentConfigProvider`).
- **`features/<domain>/`**: Tách lập 7 phân hệ độc lập (`reconciliation`, `investigation`, `approvals`, `portfolio`, `governance`, `ingest`, `agent-settings`), mỗi phân hệ sở hữu `types.ts` (Zod), `api.ts`, `hooks.ts`, `components/` và `pages/` riêng để các thành viên trong nhóm phát triển song song không xung đột Git.
- **`shared/`**: Hạ tầng HTTP client tự gắn RBAC & Custom LLM headers, bộ lưu trữ khóa phiên `sessionStorage` an toàn, định dạng tiền VND `tabular-nums`, từ điển song ngữ `VI/EN` và UI primitives chuẩn **VPBank Prosperity Ledger**.

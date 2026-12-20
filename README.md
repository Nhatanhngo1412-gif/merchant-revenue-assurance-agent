# RevGuard — AI Merchant Revenue Assurance Agent (VPBank Hack4Biz 2026)

Nền tảng đối soát dòng tiền đa kênh 100% số nguyên VND kết hợp **Multi-Turn Read-Only Tool-Calling AI Agent (8 công cụ chỉ đọc · 0 công cụ ghi)**, kiểm soát phê duyệt 2 cấp **Maker-Checker**, ẩn danh dữ liệu cá nhân theo **Nghị định 13/2023/NĐ-CP**, và quản trị **Consent vay vốn SME** dành cho hộ kinh doanh/doanh nghiệp và Chuyên viên QHKH **VPBank**.

- **Bản Live Vercel Production (Full React SPA + FastAPI + Live AI):** https://merchant-revenue-assurance-agent.vercel.app/
- **Swagger / OpenAPI (`/api/v1/docs`):** https://merchant-revenue-assurance-agent.vercel.app/api/v1/docs
- **Runtime chính thức:** Python FastAPI (`backend/main.py` trên Local / Docker Compose + PostgreSQL 16 / Vercel `api/index.py`). Tệp `frontend/worker.ts` chỉ là adapter tùy chọn cho Cloudflare D1 tĩnh; mọi kiểm thử nạp thư mục BTC nhiều bảng CSV và Live Tool-Calling Agent chạy đầy đủ trên FastAPI.

---

## 1. Kiến trúc Monorepo Phân tầng

```text
merchant-revenue-assurance-agent/
├── backend/                          # Python 3.12+ · FastAPI v1 · Multi-Driver DB (Postgres / SQLite / D1)
│   ├── app/
│   │   ├── api/v1/                   # health.py, router.py, endpoints/*, schemas/{req,res}
│   │   ├── config/settings.py        # Cấu hình mạnh kiểu dữ liệu với pydantic-settings
│   │   ├── core/                     # client.py (DB Pool + OpenAI Tool-Calling HTTP) & exceptions.py
│   │   ├── models/base.py            # Enums, 4 vai trò RBAC & thực thể miền nghiệp vụ
│   │   ├── repositories/             # BaseRepository khóa cứng Tenant Guard + 5 domain repositories
│   │   ├── services/                 # Toán VND số nguyên, 22 luật đối soát, 8-tool Agent, Maker-Checker, Consent, Ingest
│   │   └── dependencies.py           # FastAPI Dependency Injection
│   ├── tests/                        # Unit tests & Integration HTTP tests (pytest + httpx.AsyncClient)
│   ├── main.py                       # Điểm vào FastAPI
│   └── worker_entry.py               # Điểm vào ASGI cho Cloudflare Python Workers
├── frontend/                         # React 19 · Vite 6 · TypeScript 5 · Zod · TanStack Query
│   ├── DESIGN.md                     # Hợp đồng Design Tokens chuẩn VPBank Prosperity Ledger
│   ├── public/                       # Logo vector gốc (logo.svg, logo-mark.svg)
│   ├── src/
│   │   ├── app/                      # <App />, WorkspaceShell & bảng định tuyến
│   │   ├── providers/                # Cây DI Provider (Query, Theme, I18n, Session, AgentConfig)
│   │   ├── shared/                   # HTTP client, tokenStore, VND tabular formatter, i18n, UI primitives
│   │   ├── features/                 # 7 module độc lập (reconciliation, investigation, approvals, portfolio, governance, ingest, agent-settings)
│   │   ├── config/env.ts             # Biến môi trường xác thực bằng Zod
│   │   └── styles/                   # CSS Tokens Sáng/Tối chuẩn VPBank Prosperity Ledger
│   └── tests/                        # Unit & Integration UI tests (Vitest + Testing Library)
├── deployment/                       # Multi-stage Dockerfile (BE & FE), docker-compose.yml, postgres/init.sql, Cloudflare D1 seeder
├── docs/                             # BRD, Business Flow, Use Cases, OpenAPI, Brand Design, Logo Spec & Wireframes
├── prompt/                           # Tài liệu Prompt Engineering & 6 Guardrails (Deliverable #8 — khớp 1:1 với code)
├── scripts/                          # Kịch bản đánh giá định lượng AI Agent trên model thật (run_ai_eval.py)
├── dataset/                          # Tập dữ liệu chuẩn 40 cửa hàng · 2.400 đơn · 50 ca T+2 practice
├── .pre-commit-config.yaml           # Chốt chặn Lint + Typecheck + Test tự động cho cả BE & FE
└── Makefile                          # Bộ lệnh 1 chạm đa nền tảng (Windows / macOS / Linux)
```

*(Mỗi thư mục trong toàn bộ repository đều có file `README.md` riêng giải thích chức năng và quy ước của thư mục đó).*

---

## 2. Cài đặt & Khởi chạy Nhanh (Setup & Run Steps)

### Cách 1 — Chạy Local không cần Docker (1 phút trên Windows / macOS / Linux)

```bash
# 1. Khởi tạo môi trường ảo Python, cài thư viện BE + FE và gắn pre-commit hooks
make setup
# (Hoặc trên Windows chưa cài make: python -m venv .venv && .venv\Scripts\pip install -r backend/requirements.txt && cd frontend && npm.cmd install)

# 2. Mở Terminal 1 chạy Backend FastAPI (tự động nạp 40 cửa hàng / 2.400 đơn vào SQLite ngay lần đầu):
make dev-be
# -> API & Swagger sẵn sàng tại http://127.0.0.1:8000/api/v1/docs

# 3. Mở Terminal 2 chạy Frontend React + Vite:
make dev-fe
# -> Mở trình duyệt tại http://127.0.0.1:5173
```

### Cách 2 — Chạy trọn bộ bằng Docker Compose + PostgreSQL 16

```bash
cp .env.example .env
make docker-up
# Hoặc: docker compose -f deployment/docker-compose.yml up -d --build
```
- Giao diện Web (Nginx SPA + `/api/v1` proxy): `http://127.0.0.1:3000`
- Backend FastAPI + PostgreSQL 16 (`deployment/postgres/init.sql`): `http://127.0.0.1:8000/api/v1/docs`

### Đấu nối Custom LLM API cho Agent Tool-Calling (Deliverable #8)
- Hệ thống hoạt động **100% không lỗi ngay cả khi không nhập API Key** nhờ chế độ `Deterministic 8-Tool Fallback`.
- Để chạy **Live Multi-Turn Function/Tool-Calling** với bất kỳ nhà cung cấp nào (`OpenAI`, `Google Gemini OpenAI-Endpoint`, `OpenRouter`, `Groq`, hoặc `Custom Proxy`): mở tab **`Cài đặt AI & API`** ngay trên giao diện Web, nhập `Base URL` + `API Key` + `Model ID` và bấm **`Test Kết nối & Tool-Calling`**. Khóa API chỉ giữ trong `sessionStorage` của trình duyệt người đang test, tuyệt đối không lưu lộ vào DB chung.

---

## 3. Giả định & Giới hạn Hệ thống (Assumptions & Limitations — Deliverable #10)

### Giả định nghiệp vụ (Assumptions)
1. **Ngày chốt đối soát chuẩn (`as_of_date`)**: Mặc định khóa tại **`2026-12-02`** theo quy chuẩn bộ dữ liệu chính thức để mọi con số ngày quá hạn, tuổi nợ và hạn thanh toán tái lập chính xác 100%.
2. **Lịch ngày làm việc Việt Nam năm 2026 & Giờ Cut-off**: Tính Thứ Hai – Thứ Sáu, trừ các ngày lễ quốc gia Việt Nam năm 2026 (lễ Quốc khánh nghỉ ngày `02/09/2026`, ngày `03/09/2026` tính ngày làm việc bình thường theo `dataset/docs/reconciliation-rules.md`). Giao dịch phát sinh vào ngày nghỉ hoặc sau `cutoff_hour` của hợp đồng (ví dụ `17:00`) được dời ngày gốc sang ngày làm việc kế tiếp.
3. **Biểu phí thẻ đa rail chưa rõ loại thẻ**: Khi một cửa hàng có đồng thời hợp đồng thẻ nội địa và thẻ quốc tế mà phí thực thu trên cổng không khớp chính xác biểu nào, Engine tạm tính theo biểu thẻ nội địa và gắn cờ `assumed_card_rail = true` để nhân viên kiểm chứng.
4. **Tư vấn dịch vụ VPBank & Lộ trình mở rộng (Roadmap)**: Tài liệu tham chiếu dịch vụ VPBank không công bố biểu phí cố định công khai; mọi gợi ý `VPBank MerchantQR`, `SmartPOS`, `SoftPOS`, `EcomPay`, `VPBank NEOBiz` đều tuân thủ nguyên tắc **Market-First** (`Giữ / Đổi nhà cung cấp / Thêm / Giảm-Bỏ kênh`), nêu rõ **điều kiện để VPBank trở thành lựa chọn tốt hơn**, và ghi rõ lưu ý xác nhận biểu phí chính thức từ VPBank. Phần chia sẻ doanh thu xác thực cho vay vốn SME được đánh dấu rõ là **Lộ trình mở rộng (Roadmap)** và mặc định khóa chờ sự đồng ý của chủ cửa hàng.
5. **Theo dõi hạn phản hồi Chargeback**: Các bút toán tranh chấp thẻ (`CHARGEBACK`) tự động gắn mốc hạn phản hồi giả định 14 ngày theo quy tắc tổ chức thẻ (Visa/Mastercard/NAPAS) kèm danh sách chứng từ bắt buộc cần nộp.

### Giới hạn hiện tại (Limitations)
1. **Không tự động dịch chuyển tiền thật**: Theo nguyên tắc an toàn tài chính (`BR-01`), AI Agent chỉ có **8 công cụ đọc (`0` công cụ ghi)** — không gọi trực tiếp API chuyển khoản hoàn tiền hay ghi đè ERP của đối tác; bước thực thi cuối cùng sau phê duyệt Maker-Checker được xác nhận thông qua mã chứng từ `proof_ref`.
2. **Xác thực vai trò Demo RBAC**: Phiên bản MVP phục vụ chấm thi cho phép chuyển đổi nhanh giữa 4 vai trò (`Kế toán`, `Chủ cửa hàng`, `VPBank RM`, `Kiểm toán`) ngay trên thanh bên qua header `X-RevGuard-Role` thay vì cổng SSO OAuth2 doanh nghiệp; trong triển khai thực tế tại ngân hàng, `ActorContext` sẽ gắn trực tiếp vào JWT/OIDC của VPBank NEOBiz.
3. **Lưu trữ trên Vercel Serverless vs Docker Production**: Bản demo trực tuyến trên Vercel dùng SQLite tại `/tmp/revguard.db` (dữ liệu phiên duyệt/audit tồn tại theo vòng đời container serverless và tự khởi tạo sạch khi container mới bật lên); để lưu trữ bền vững lâu dài cho vận hành thật, chạy bản **Docker Compose + PostgreSQL 16** (`make docker-up`, sử dụng `deployment/postgres/init.sql`).

---

## 4. Kiểm thử Nghiệp vụ & Tự động (Testing — Deliverable #10)

### Chạy bộ kiểm thử tự động & Pre-commit

```bash
make lint        # Ruff check + Ruff format + ESLint + TypeScript strict check
make test        # Pytest (21 Unit & Integration BE) + Vitest (6 Unit & Integration FE)
make pre-commit  # Chạy toàn bộ pre-commit hooks trên tất cả các file
.venv/Scripts/python scripts/run_ai_eval.py  # Chạy bộ AI Eval 10 kịch bản thật trên LLM đang kết nối
```
- **Độ chính xác định lượng trên bộ dữ liệu chuẩn**: **`40`** cửa hàng · **`2.400`** đơn hàng · **`22/22`** nhóm nguyên nhân gốc · **`50/50` (`100%`)** khớp tập `practice_t2_payouts.csv` · **`145/145`** vận đơn COD · **`15/15`** đơn `CHARGEBACK` theo dõi hạn phản hồi 14 ngày · **`29`** tín hiệu AML/dòng tiền trộn lẫn · Đủ 6 chỉ số `6.2 Analyze` theo cửa hàng và từng kênh (`match rate`, `khấu trừ & phí thực tế %`, `tốc độ tiền về ngày TB`, `đơn lệch`, `open exposure`, `thời gian quá hạn 0-7d/8-30d/31-60d/>60d`) + xuất CSV an toàn PII (`/api/v1/merchants/{id}/export.csv`) + SSE streaming 8 công cụ thời gian thực (`/investigate-stream`).

### Bốn Tình huống Đối soát Trọng tâm (The Four Core Situations)

| Tình huống & Mã đơn | Bản ghi chứng từ liên quan | Kết luận của Hệ thống & AI Agent | Vì sao kết luận này đúng? |
| :--- | :--- | :--- | :--- |
| **1. Thất thoát tiền thu hộ COD quá hạn**<br>`ORD-00047` (`MCH-018`) | `ORD-00047`, hợp đồng `CTR-0211` (J&T COD: `150 bps + 11.000 ₫`, SLA `7` ngày làm việc), `PAY-000045`, vận đơn `SHP-000003` (`JNT00000002`). | Phân loại **`COD_NOT_REMITTED` · `P1`**. Phải nhận `418.460 ₫`, thực nhận `0 ₫`, rủi ro mở **`+418.460 ₫`**, đề xuất gửi biên bản đòi tiền J&T. | Đơn đặt ngày lễ `02/09/2026` → ngày gốc tính từ `03/09/2026` + `7` ngày làm việc = hạn payout `14/09/2026` (ân hạn hết `15/09/2026`). Tại `02/12/2026` đã quá hạn `78` ngày mà chưa có dòng quyết toán nào. |
| **2. Rủi ro tiền khách hàng (Thu trùng 2 lần)**<br>`ORD-00373` (`MCH-011`) | `ORD-00373`, hợp đồng `CTR-0121` (`88 bps`), 2 giao dịch VNPAY thành công `PAY-000368` & `PAY-000369`, lô quyết toán `STL-00203`, sao kê `BNK-000512`. | Phân loại **`DUPLICATE_CAPTURE` · `P0`**. Net hợp đồng `922.807 ₫`, thực nhận `1.845.614 ₫`, giữ thừa **`-922.807 ₫`**. Bắt buộc **Maker-Checker 2 cấp**. | Khách bị trừ tiền 2 lần và cả 2 giao dịch đều đã quyết toán về sao kê ngân hàng. Vì đây là tiền của khách hàng (`P0`) và cần điều chỉnh hoàn trả, hệ thống cấm tự động chi và ép 2 người duyệt độc lập (`BR-01`, `BR-03`). |
| **3. Không báo động giả sau giờ Cut-off / Cuối tuần**<br>`ORD-02186` (`MCH-018`) | `ORD-02186` (`21/11/2026 18:58`), hợp đồng `CTR-0210` (GHTK COD, cut-off `17:00`, SLA `7` ngày làm việc), `PAY-002183`, `SHP-000136`. | Phân loại **`IN_TRANSIT` · `P4` (`NO ACTION / WAIT`)**. Rủi ro mở **`0 ₫`**, giao diện **tự động khóa nút tạo khiếu nại**. | Đặt tối Thứ Bảy sau `17:00` cut-off → ngày gốc dời sang Thứ Hai `23/11/2026` + `7` ngày làm việc = hạn payout `02/12/2026`, hạn ân hạn `03/12/2026`. Tại ngày chốt `02/12/2026` vẫn hoàn toàn hợp lệ trong hạn. |
| **4. Thu vượt phí & Lệch sổ kế toán nội bộ**<br>`ORD-01267` (`MCH-033`) & `ORD-00315` (`MCH-018`) | `ORD-01267` (OnePay trừ phí vượt biểu phí hợp đồng `+33.128 ₫`) & `ORD-00315` (tiền ngân hàng đã về đủ `113.958 ₫` nhưng sổ phụ `131 AR` chưa trích đủ phí). | `ORD-01267`: **`FEE_OVERCHARGE` · `P2`** (đòi phần phí thu vượt `+33.128 ₫`).<br>`ORD-00315`: **`FEE_NOT_ACCRUED` · `P3`** (chỉ lập bút toán điều chỉnh sổ nội bộ, `0 ₫` đòi đối tác, **2 cấp duyệt**). | Tách bạch chính xác giữa **mất tiền thật phía đối tác** (`ORD-01267`) và **sai lệch hạch toán nội bộ khi tiền đã nằm trong ngân hàng** (`ORD-00315`), giúp cửa hàng không gửi khiếu nại nhầm sang đối tác. |

### Hai Góc nhìn Người dùng (The Two Persona Views) & Các Edge Cases Bảo mật
1. **Góc nhìn Cửa hàng (`Kế toán` & `Chủ cửa hàng` — Tab Sổ cái, Phê duyệt 2 cấp, Consent)**:
   - Theo dõi từng đơn hàng, mở ngăn kéo chạy Agent 8 công cụ đọc chứng từ đã ẩn PII, trình duyệt Bước 1 (`Kế toán`) → Bước 2 độc lập (`Chủ cửa hàng`) → nhập mã `proof_ref` đóng hồ sơ.
2. **Góc nhìn Ngân hàng (`Chuyên viên QHKH VPBank` — Tab Cổng VPBank RM)**:
   - Giám sát sức khỏe 40 cửa hàng, xem tư vấn gói thu hộ VPBank khách quan, rà soát 29 bút toán nạp vốn/chuyển khoản cá nhân trộn lẫn (AML), và chỉ xem được **Doanh thu xác thực xét vay SME** của cửa hàng nào đã được chính Chủ cửa hàng bật Consent.
3. **Edge Cases đã kiểm chứng bằng Automated Tests**:
   - **Tenant Isolation (`HTTP 403`)**: Tài khoản `MCH-018` cố truy vấn `MCH-011` bị chặn `403` và ghi ngay sự kiện `cross_tenant_access_blocked` vào `audit_log`.
   - **Chặn tự phê duyệt 2 bước (`HTTP 409 Conflict`)**: Người duyệt Bước 1 cố bấm duyệt Bước 2 trên cùng hồ sơ bị chặn `409` (`maker_checker_self_approval_blocked`).
   - **Chặn RM tự mở khóa dữ liệu vay (`HTTP 403`)**: `bank_rm` gọi API bật Consent bị từ chối `403` (`unauthorized_consent_toggle_blocked`).
   - **Chống AI bịa mã chứng từ, bịa số tiền trong câu văn, báo động giả & Prompt Injection (`GR-03`–`GR-06`)**: Hậu kiểm mọi số tiền VND và mã chứng từ trong văn bản AI sinh ra, ép rỗng thư đòi tiền cho đơn `IN_TRANSIT`, vô hiệu hóa Prompt Injection trong `<untrusted_user_question>`, và hiển thị minh bạch từng chốt kiểm tra (`Đạt` / `Đã tự chặn`) lên giao diện lẫn `audit_log`.
   - **Live AI Channel Advisory (`POST /api/v1/merchants/{id}/advisory`)**: Kích hoạt thật `SYSTEM_PROMPT_ADVISORY` trên số liệu 6 kênh đã kiểm chứng, chặn số liệu bịa và khóa bắt buộc lưu ý biểu phí VPBank + nhãn Roadmap.

---

## 5. Quy trình Làm việc Nhóm & Thành viên

Quy trình phân nhánh (`main`, `develop`, `feature/US-XX-...`), chuẩn Conventional Commits và checklist review PR của cả nhóm được quy định chi tiết tại [CONTRIBUTING.md](CONTRIBUTING.md).

| # | Họ tên | GitHub | Vai trò |
| :--- | :--- | :--- | :--- |
| 1 | Ngô Đình Nhật Anh | [@Nhatanhngo1412-gif](https://github.com/Nhatanhngo1412-gif) | Git master |
| 2 | Nguyễn Lê Gia Huy | [@NH07D3V](https://github.com/NH07D3V) | Business analyst |
| 3 | Phan Văn Mạnh | [@manhcot](https://github.com/manhcot) | Product Owner |
| 4 | Nguyễn Việt Hưng | [@VietHungDev07](https://github.com/VietHungDev07) | Dev |
| 5 | Nguyễn Đăng Khoa | [@Khoahehe0001](https://github.com/Khoahehe0001) | Project Manager |
| 6 | Trịnh Khang Huy | [@RedR25](https://github.com/RedR25) | Mentor |

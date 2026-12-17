# Sơ đồ Tuần tự (Sequence Diagrams) — RevGuard (Deliverable 6)

- **Đội dự thi:** IDA MCP — VPBank Hack4Biz 2026 (Topic 2: AI Merchant Revenue Assurance Agent)
- **Người phụ trách BA:** Nguyễn Lê Gia Huy (`@NH07D3V`)
- **Đồng bộ mã nguồn:** Nhánh `production` (Unified Platform `/v2` + Legacy `/v1`, bộ dữ liệu chính thức 40 cửa hàng / 2.400 đơn / 22 nhóm nguyên nhân)
- **Tài liệu trình bày đầy đủ (PDF / DOCX) & hình độ phân giải cao cho slide:**
  - `docs/Sequence_Diagram_RevGuard.pdf`
  - `docs/Sequence_Diagram_RevGuard.docx`
  - `docs/diagrams/04_sequence_ai_investigation.png`
  - `docs/diagrams/05_sequence_maker_checker_approval.png`
  - `docs/diagrams/06_sequence_mocked_ingest_consent_rm.png`

---

## 0. Bản đồ 6 thành phần tương tác (User · Application · Rules · AI · Data · Mocked Systems)

| Thành phần | Đại diện trong hệ thống RevGuard (`production`) | Vai trò & Giới hạn kiểm soát |
|---|---|---|
| **1. User** | 4 vai trò RBAC (`merchant_accountant`, `merchant_owner`, `bank_rm`, `ops_auditor`) | Khởi chạy đối soát, hỏi AI, phê duyệt 1–2 cấp, bật/tắt Consent vay SME, xem danh mục & kiểm toán |
| **2. Application** | Giao diện Web 5 tab (`ui/index.html`, `ui/assets/app.js`) + FastAPI (`api/main.py`, `api/v2_routes.py`) | Điều phối request/response, hiển thị dòng tiền 5 bước, khóa nút khi đơn còn hạn, đóng gói Evidence Pack |
| **3. Rules** | `OfficialDatasetEngine`, `contract_math.py`, `tenant_guard.py`, `pii_masker.py`, `agent/tools.py`, `agent/validator.py`, `api/approval.py`, `api/consent.py` | **0% AI tính tiền**: tính số nguyên VND, lịch ngày làm việc VN, 8 tool chỉ đọc, che PII NĐ 13/2023, hậu kiểm citation/`ABSTAIN`, luật Maker-Checker 2 cấp (`409`) & Consent Gate (`403`) |
| **4. AI** | `_maybe_enhance_with_live_llm` / `_call_openai_narrative` (`gpt-4o-mini` / AI Gateway / Gemini) | Chỉ diễn giải tiếng Việt dễ hiểu & soạn nháp tin nhắn đòi tiền từ bằng chứng đã kiểm chứng; không tính tiền, không gọi write tool |
| **5. Data** | `dataset/data/revenue_assurance.sqlite` (read-only, 2.400 đơn) + `data/app.db` (`merchants`, `orders`, `approvals`, `consents`, `audit_log` bất biến) | Lưu chứng từ gốc, trạng thái duyệt, trạng thái Consent và nhật ký kiểm toán append-only (trigger SQLite chặn `UPDATE`/`DELETE`) |
| **6. Mocked Systems** | `MockPOSAdapter`, `MockMarketplaceAdapter`, `MockCarrierCODAdapter`, `MockBankGLAdapter` (`SimulationConfig`), `FileUploadAdapter`, `VPBANK_PRODUCT_CATALOG`, `verified_builtin`/`deterministic_draft` fallback | Giả lập nguồn dữ liệu 6 kênh (có thể bơm độ trễ/lỗi), danh mục biểu phí VPBank tham chiếu (07/12/2026) và chế độ dự phòng cố định khi không cấu hình LLM API key |

---

## 1. Luồng Đối soát, Điều tra AI & Guardrails (Đủ 6 thành phần)

*Minh họa trực tiếp trên đơn lệch thật `ORD-00047` (`MCH-018`, `COD_NOT_REMITTED`, thiếu `418.460đ`) và đơn trong hạn `ORD-02186` (`IN_TRANSIT`, `0đ` exposure).*

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng<br/>(Kế toán cửa hàng)
    participant App as Ứng dụng<br/>(Web UI + FastAPI /v2)
    participant Rules as Bộ luật & Guardrails<br/>(Engine · 8 Tools · PII · Citation)
    participant AI as Trợ lý AI<br/>(Live LLM Gateway)
    participant Data as Dữ liệu<br/>(Official SQLite + app.db/Audit)
    participant Mock as Hệ thống giả lập<br/>(Mock Adapters & AI Fallback)

    Note over Mock,Data: Nạp dữ liệu nền từ 6 kênh (POS, Sàn, COD, Ngân hàng/GL)
    Mock->>Data: Đồng bộ bảng kê qua 4 Mock*Adapter (SimulationConfig) / FileUploadAdapter

    User->>App: Chọn đơn (ORD-00047 / ORD-02186) & bấm "Chạy AI Điều tra"
    App->>Rules: POST /v2/merchants/{id}/orders/{oid}/investigate<br/>Kiểm tra RBAC & cô lập tenant (_enforce_tenant_scope)

    alt Truy cập chéo cửa hàng khác (VD MCH-018 đọc MCH-011)
        Rules->>Data: Ghi audit_log (cross_tenant_blocked)
        Rules-->>App: Từ chối HTTP 403
        App-->>User: Báo chặn truy cập chéo
    else Hợp lệ trong phạm vi cửa hàng
        Rules->>Data: Chạy 8 công cụ chỉ đọc (READONLY_TOOL_ALLOWLIST, 0 write tools)
        Data-->>Rules: Đơn hàng, hợp đồng, payment, settlement/COD, sao kê, AR/GL, ops_tickets
        Rules->>Rules: Tính cố định Net VND, thuế GTGT, lịch lễ VN & gắn 1/22 root_cause<br/>Che PII người mua NĐ 13/2023 (ensure_no_raw_pii_in_payload)

        alt Có cấu hình LLM API Key (AI Gateway / OpenAI / Gemini)
            Rules->>AI: Gửi ngữ cảnh đã che PII + mã chứng từ hợp lệ (0% phép tính)
            AI-->>Rules: Trả diễn giải tiếng Việt & nháp nội dung làm việc
        else Sandbox không cấu hình API Key / Lỗi kết nối LLM
            Rules->>Mock: Gọi chế độ dự phòng cố định (verified_builtin / deterministic_draft)
            Mock-->>Rules: Trả giải thích & mẫu đòi tiền chuẩn xác 100% theo dữ liệu gốc
        end

        Rules->>Rules: Post-LLM Citation Guard & ABSTAIN Guard<br/>(Thiếu chứng từ -> ABSTAIN · Đơn IN_TRANSIT -> khóa tạo đề xuất)
        Rules-->>App: Trả investigation + tool_trace (8 bước) + claim_draft_vi

        opt Đơn lệch hợp lệ & create_proposal = true (không phải IN_TRANSIT / ABSTAIN)
            App->>Data: Lưu hồ sơ approvals (status = PENDING)
        end
        App->>Data: Ghi audit_log bất biến (ai_order_investigated)
        App-->>User: Hiển thị 5 bước dòng tiền, 8 bước trace AI, tin đòi tiền & nút duyệt
    end
```

---

## 2. Luồng Phê duyệt 2 cấp Maker-Checker & Đóng hồ sơ kèm chứng từ

*Minh họa trên đơn `ORD-00373` (`MCH-011 Denim Dust Studio`, `DUPLICATE_CAPTURE`, mức `P0`, giữ thừa `-922.807đ` tiền khách hàng -> bắt buộc 2 người duyệt độc lập).*

```mermaid
sequenceDiagram
    autonumber
    actor Maker as Kế toán cửa hàng<br/>(Người duyệt bước 1)
    actor Checker as Chủ cửa hàng<br/>(Người duyệt bước 2)
    participant App as Ứng dụng<br/>(Web UI + FastAPI /v2)
    participant Rules as Luật Maker-Checker<br/>(api/approval.py + RBAC)
    participant Data as Dữ liệu & Audit<br/>(app.db: approvals · audit_log)
    participant Ext as Thực hiện ngoài / Giả lập<br/>(Hoàn tiền / Đối soát & UNC)

    Maker->>App: Mở tab Phê duyệt & bấm "Duyệt bước 1" (POST .../approvals/{aid}/decide)
    App->>Rules: Kiểm tra vai trò & quy tắc required_approvers<br/>(P0 / > 1.000.000đ / BOOK_VS_PAYOUT => bắt buộc 2 người)
    Rules->>Data: Cập nhật approver_1, status = AWAITING_SECOND_APPROVER<br/>+ Ghi audit_log (approval_first_approved)
    Data-->>App: Xác nhận lưu
    App-->>Maker: Hiển thị trạng thái "Chờ Chủ cửa hàng duyệt bước 2"

    opt Kế toán thử tự bấm duyệt bước 2 (cùng tài khoản)
        Maker->>App: Gửi POST .../decide lần 2 bằng cùng approver_name
        App->>Rules: Kiểm tra trùng tên người duyệt bước 1 (case-insensitive)
        Rules-->>App: Chặn MakerCheckerError (HTTP 409)
        App-->>Maker: Cảnh báo vi phạm nguyên tắc kiểm soát 2 cấp
    end

    Checker->>App: Đăng nhập độc lập & bấm "Duyệt chốt bước 2" (POST .../decide)
    App->>Rules: Xác nhận approver_2 != approver_1 & quyền merchant_owner
    Rules->>Data: Cập nhật approver_2, status = APPROVED<br/>+ Ghi audit_log (approval_approved)
    Data-->>App: Xác nhận lưu
    App-->>Checker: Mở khóa bước thực hiện & nhập mã chứng từ

    Note over Maker,Ext: AI không bao giờ tự chuyển tiền hay tự ghi sổ
    Checker->>Ext: Thực hiện hoàn tiền / gửi khiếu nại ngoài hệ thống (hoặc giả lập UNC)
    Ext-->>Checker: Nhận mã chứng từ thực hiện (VD: UNC-VPB-2026-0373)

    Checker->>App: Nhập proof_ref & bấm "Đóng hồ sơ" (POST .../approvals/{aid}/close)
    App->>Rules: Kiểm tra status == APPROVED & proof_ref không rỗng (ProofRequiredError)
    alt Bỏ trống mã chứng từ
        Rules-->>App: Từ chối HTTP 400
        App-->>Checker: Yêu cầu bắt buộc nhập mã chứng từ thực hiện
    else Có mã chứng từ hợp lệ
        Rules->>Data: Cập nhật status = CLOSED, closure_proof_ref<br/>+ Ghi audit_log bất biến (approval_closed)
        Data-->>App: Hoàn tất (trigger chặn sửa/xóa audit_log)
        App-->>Checker: Đóng hồ sơ thành công & sẵn sàng xuất Evidence Pack JSON
    end
```

---

## 3. Luồng Nạp bảng kê giả lập, Tư vấn kênh VPBank & Consent Gate

*Minh họa tương tác giữa Mocked Systems (upload/adapters & biểu phí VPBank 07/12/2026), Chuyên viên QHKH VPBank (`bank_rm`) và Chủ cửa hàng (`merchant_owner`).*

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Chủ cửa hàng<br/>(merchant_owner)
    actor RM as Chuyên viên VPBank<br/>(bank_rm)
    participant App as Ứng dụng<br/>(Web UI + FastAPI /v2)
    participant Rules as Luật Consent & RBAC<br/>(api/consent.py · vpbank_fit)
    participant Data as Dữ liệu & Audit<br/>(Official SQLite + app.db)
    participant Mock as Hệ thống giả lập & VPBank<br/>(Adapters · Catalog 07/12/2026)

    rect rgb(248, 250, 252)
        Note over Owner,Mock: Nhánh A — Tải bảng kê CSV/XLSX & chuẩn hóa nguồn giả lập
        Owner->>App: Tải tệp .csv / .xlsx (POST /v2/merchants/{id}/upload)
        App->>Mock: Chuyển tệp cho FileUploadAdapter.parse_file()
        Mock-->>App: Danh sách OrderRecord đã chuẩn hóa cột & tiền VND
        App->>Rules: Ước tính phí hợp đồng cố định (round_bps_vnd) & tách dòng ngoài bán hàng (VD 80tr nạp vốn)
        Rules->>Data: Ghi nhận file_ingested vào audit_log
        App-->>Owner: Trả bảng xem trước & tổng tiền dự kiến nhận
    end

    rect rgb(240, 253, 244)
        Note over Owner,Mock: Nhánh B — Cổng VPBank RM, Tư vấn kênh & Consent Gate xét vay SME
        RM->>App: Mở Danh mục 40 cửa hàng (GET /v2/portfolio)
        App->>Rules: Kiểm tra vai trò bank_rm & đọc trạng thái Consent từng cửa hàng
        Rules->>Data: Truy vấn tổng hợp 2.400 đơn & bảng consents (mặc định SME_LENDING = 0)
        Rules->>Mock: Đối chiếu VPBANK_PRODUCT_CATALOG (biểu phí tham chiếu 07/12/2026)
        Mock-->>Rules: So sánh khách quan thị trường vs gói VPBank gần nhất (MerchantQR/SmartPOS/SoftPOS/EcomPay)
        Rules-->>App: Trả danh mục 40 quán với sme_lending_locked = true (ẩn doanh thu vay)
        App-->>RM: Hiển thị 40 quán, gợi ý thu hộ & trạng thái "Đã khóa" doanh thu vay

        opt Chuyên viên VPBank thử tự bật Consent cho MCH-018
            RM->>App: POST /v2/merchants/MCH-018/consent {granted: true}
            App->>Rules: Kiểm tra vai trò == merchant_owner
            Rules->>Data: Ghi audit_log (consent_modify_denied)
            Rules-->>App: Chặn HTTP 403 (Chỉ Chủ cửa hàng được bật/thu hồi)
            App-->>RM: Báo từ chối thao tác (HTTP 403)
        end

        Owner->>App: Bật "Chia sẻ doanh thu xét vay SME" (POST /v2/merchants/MCH-018/consent)
        App->>Rules: Xác nhận đúng merchant_owner & scope hợp lệ
        Rules->>Data: Cập nhật consents (granted = 1) + Ghi audit_log (consent_granted)
        App-->>Owner: Xác nhận đã mở chia sẻ cho VPBank

        RM->>App: Tải lại GET /v2/portfolio
        App->>Rules: Kiểm tra is_consent_granted(MCH-018, SME_LENDING) == true
        Rules-->>App: Mở khóa verified_revenue_for_lending_vnd
        App-->>RM: Hiển thị doanh thu xác thực phục vụ thẩm định vay SME
    end
```

---

## 4. Bảng truy vết Endpoint thực tế trên nhánh `production`

| Nghiệp vụ | Endpoint Unified Platform `/v2` (`api/v2_routes.py`) | Endpoint Legacy `/v1` (`api/main.py`) | Kiểm soát bảo mật áp dụng |
|---|---|---|---|
| Không gian làm việc cửa hàng & KPI 6 kênh | `GET /v2/merchants/{id}/workspace` | `GET /merchants/{id}/dashboard` | Tenant isolation (`403`) |
| Chi tiết 5 chặng dòng tiền 1 đơn hàng | `GET /v2/merchants/{id}/orders/{oid}` | `GET /merchants/{id}/orders/{oid}` | Tenant isolation + PII masking |
| Điều tra AI (8 tool chỉ đọc + Guardrails) | `POST /v2/merchants/{id}/orders/{oid}/investigate` | `POST /merchants/{id}/orders/{oid}/investigate` | 0% LLM math, PII & Citation Guard, `ABSTAIN` |
| Phê duyệt / Từ chối đề xuất (Maker-Checker) | `POST /v2/merchants/{id}/approvals/{aid}/decide` | `POST /merchants/{id}/approvals/{aid}/approve` | Chặn tự duyệt (`409`), bắt buộc lý do từ chối (`400`) |
| Đóng hồ sơ kèm mã chứng từ thực hiện | `POST /v2/merchants/{id}/approvals/{aid}/close` | `POST /merchants/{id}/approvals/{aid}/close` | Bắt buộc đã `APPROVED` & có `proof_ref` (`400`) |
| Xem & Bật/Thu hồi Consent vay SME | `GET` / `POST /v2/merchants/{id}/consent` | `GET` / `POST /merchants/{id}/consent` | Chỉ `merchant_owner`; chặn `bank_rm` (`403`) |
| Danh mục 40 cửa hàng & Tư vấn gói VPBank | `GET /v2/portfolio` | `GET /rm/portfolio` | Consent Gate khóa doanh thu vay mặc định |
| Tải bảng kê `.csv` / `.xlsx` | `POST /v2/merchants/{id}/upload` | `POST /merchants/{id}/ingest/upload` | `FileUploadAdapter` + ghi `audit_log` |
| Nhật ký kiểm toán bất biến & Evidence Pack | `GET /v2/merchants/{id}/audit` · `.../evidence-pack` | `GET /merchants/{id}/audit` | Append-only SQLite trigger (cấm `UPDATE`/`DELETE`) |

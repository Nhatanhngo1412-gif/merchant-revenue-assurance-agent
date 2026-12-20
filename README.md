# RevGuard — AI Merchant Revenue Assurance Agent (VPBank Hack4Biz 2026)

Deterministic integer-VND multi-channel revenue reconciliation paired with a **Read-Only 8-Tool Function-Calling AI Agent (0 write tools)**, 6 post-LLM code guardrails (`GR-01`–`GR-06`), two-level **Maker-Checker** approvals, **Decree 13/2023/ND-CP & Law 91/2025/QH15** PII masking, and owner-controlled **Roadmap SME Lending Consent** for SME merchants and **VPBank** Relationship Managers.

- **GitHub Repository:** https://github.com/Nhatanhngo1412-gif/merchant-revenue-assurance-agent
- **Submitted Branch:** `production` (VPBank Hack4Biz 2026 — Topic 2 MVP)
- **Local FastAPI Swagger & OpenAPI:** `http://127.0.0.1:8000/api/v1/docs` · `/api/v1/openapi.json`
- **Live Agent Prompt & Tool Parity Spec:** `http://127.0.0.1:8000/api/v1/agent/spec`
- **Docker Unified Web + API Proxy:** `http://127.0.0.1:3000`

---

## 1. Setup & Run Steps

### Option A — Local Run in 1 Minute (Windows / macOS / Linux)

```bash
# 1. Create virtualenv, install backend & frontend packages, and enable pre-commit hooks
make setup
# Windows without make:
# python -m venv .venv && .venv\Scripts\pip install -r backend/requirements.txt && cd frontend && npm.cmd install

# 2. Terminal 1 — Start FastAPI backend (auto-seeds 40 merchants / 2,400 orders)
make dev-be
# -> http://127.0.0.1:8000/api/v1/docs

# 3. Terminal 2 — Start React 19 + Vite frontend
make dev-fe
# -> http://127.0.0.1:5173
```

### Option B — Full Docker Compose + PostgreSQL 16

```bash
cp .env.example .env
make docker-up
# Or: docker compose -f deployment/docker-compose.yml up -d --build
```
- Web UI (Nginx SPA + `/api/v1` proxy): `http://127.0.0.1:3000`
- FastAPI + PostgreSQL 16 (`deployment/postgres/init.sql` with `trg_audit_log_immutable` trigger): `http://127.0.0.1:8000/api/v1/docs`

### Connecting a Custom LLM API (Zero-Key Safe)
- RevGuard runs end-to-end with zero errors without any API key via `Deterministic 8-Tool Fallback`.
- To enable live multi-turn tool calling with OpenAI, Gemini OpenAI-compatible endpoint, OpenRouter, Groq, or DeepSeek, open the **AI Assistant** tab (`/settings`), enter `Base URL`, `API Key`, and `Model ID`, and click **Test Connection**. Keys remain strictly inside browser `sessionStorage` (sent per request via `X-RevGuard-LLM-*` headers) and are never saved to any shared database.

---

## 2. Assumptions & Limitations

### Business Assumptions
1. **Standard Reconciliation Cut-Off (`as_of_date = 2026-12-02`):** Locked to the official dataset reference date so overdue counts, aging buckets, and payout schedules are 100% reproducible.
2. **Vietnam 2026 Business Calendar & 17:00 Cut-Off:** Monday–Friday excluding `02/09/2026` National Day (`03/09/2026` is a business day per `dataset/docs/reconciliation-rules.md`). Orders placed on weekends, holidays, or `>= cutoff_hour` roll to the next business day.
3. **Sandbox `withholding_bps = 150` & Small-Seller Tariffs (Appendix A & Banking Practice Notes):** `withholding_bps = 150` for household sellers on marketplaces is a **synthetic sandbox contract deduction, NOT a statutory Vietnamese tax rate**. Small sellers without custom platform agreements are verified against published marketplace tariff schedules.
4. **Ambiguous Multi-Rail Card Contracts:** When a merchant holds both domestic and international card contracts and actual gateway fee matches neither exactly, the engine applies the domestic rail and flags `assumed_card_rail = true` for human review.
5. **Market-First VPBank Advice (Sec. 6.3) & Roadmap Lending:** Official VPBank merchant fee schedules are not in the sandbox dataset; sandbox partner fees are never reused for VPBank. Every VPBank suggestion specifies when VPBank is the better option plus a fee-confirmation disclaimer. SME lending revenue sharing is explicitly marked **Roadmap** and locked OFF by default until Shop Owner opt-in.
6. **Chargeback 14-Day Response Window:** All `15/15` `CHARGEBACK` orders track an **illustrative 14-day card-scheme baseline deadline** (actual Visa/Mastercard/NAPAS response windows vary 10–30 days) and 3 required dispute documents routed to VPBank Acquirer Ops.

### Current MVP Limitations
1. **Read-Only Action Boundary (By Design):** Per `BR-01`, the AI Agent has `8` read-only tools and `0` write tools (`HTTP 400 ToolNotAllowedError` on any write verb). Card disputes route off-platform to VPBank Acquirer Ops; COD/wallet/marketplace claims export PII-masked packs for external submission. After Maker-Checker sign-off, staff close cases with an external receipt code (`proof_ref` >= 3 chars).
2. **Demo RBAC Switcher:** Evaluators switch across 4 personas (`merchant_accountant`, `merchant_owner`, `bank_rm`, `ops_auditor`) via `X-RevGuard-Role`. In bank production, `ActorContext` binds directly to VPBank NEOBiz SSO / OIDC JWT claims.
3. **Local SQLite vs. Docker PostgreSQL 16:** Local dev runs SQLite with INSERT-only repository enforcement; Docker Compose deploys PostgreSQL 16 with DB-level trigger `trg_audit_log_immutable` (`deployment/postgres/init.sql`).
4. **Phase 2 Roadmap Items:** Multi-period cash-flow forecasting (`FR-12` / `US-14`), scheduled PDF packs, and email/Zalo SLA reminder notifications (`FR-11` / `US-15`) are explicitly scoped to Phase 2, while live CSV/JSON exports operate end-to-end in the Round 2 MVP.

---

## 3. Testing & Verification

### Automated Checks & Live AI Evaluation
```bash
make lint        # Ruff check/format + ESLint + TypeScript strict build
make test        # 21 Backend pytest + 6 Frontend Vitest tests
make pre-commit  # Full pre-commit gate
.venv/Scripts/python scripts/run_ai_eval.py  # 10/10 live AI eval on deepseek-v4.1-flash
```
- **Dataset Benchmark:** `40` merchants (16 household, 24 SMEs) · `2,400` orders · `22/22` root causes · **`50/50` (`100.00%`)** on `practice_t2_payouts.csv` · `145/145` COD shipments · `15/15` chargebacks · `29` AML / mixed-cashflow alerts.

### The Four Core Situations (Case Section 7)

| Situation & Order | Exact Source Records | System & AI Finding | Why It Is Right |
| :--- | :--- | :--- | :--- |
| **1. Overdue COD Cash Loss**<br>`ORD-00047` (`MCH-018`) | `ORD-00047`, `CTR-0211` (J&T COD: 150 bps + 11,000 VND, 7 BD), `PAY-000045`, `SHP-000003` (`JNT00000002`), `JNL-00047` | **`COD_NOT_REMITTED` · `P1`**. Net `418,460 VND`, received `0 VND`, open gap **`+418,460 VND`**. Drafts J&T claim (1 approver). | Placed on National Day `02/09/2026` -> rolls to `03/09` + 7 BD = due `14/09/2026` (grace `15/09/2026`). 78 days past grace at `02/12/2026` with zero settlement. |
| **2. Customer Money Risk (Double Capture)**<br>`ORD-00373` (`MCH-011`) | `ORD-00373`, `CTR-0121` (88 bps), `PAY-000368` & `PAY-000369`, `STL-00203`, `BNK-000512`, `JNL-00373` | **`DUPLICATE_CAPTURE` · `P0`**. Net `922,807 VND`, received `1,845,614 VND`, over-collected **`-922,807 VND`**. Forces **2-level Maker-Checker**. | Customer was charged twice and both captures settled to the bank. Customer funds (`P0`) forbid auto-refund and mandate 2 distinct signers with `merchant_owner` at L2 (`BR-01`, `BR-03`). |
| **3. No False Alarm After 17:00 Cut-Off**<br>`ORD-02186` (`MCH-018`) | `ORD-02186` (`2026-11-21 18:58`), `CTR-0210` (GHTK COD, 17:00 cut-off, 7 BD), `PAY-002183`, `SHP-000136`, `JNL-02186` | **`IN_TRANSIT` · `P4` (`NO ACTION / WAIT`)**. Expected `120,990 VND`, open gap **`0 VND`**, `claim_draft_vi = ""`, claim button locked. | Ordered Saturday after 17:00 -> shifts to Monday `23/11` + 7 BD = due `02/12/2026` (grace `03/12/2026`). Still completely on schedule at `02/12/2026`; forced `POST /approvals` returns `HTTP 422`. |
| **4. Bookkeeping Gap vs. Partner Fee Overcharge**<br>`ORD-00799` (`MCH-011`), `ORD-00315` (`MCH-018`) & `ORD-01267` (`MCH-033`) | `ORD-00799` (`CTR-0129`, `STL-00635`, `BNK-000525`, `JNL-00799`); `ORD-00315` (`CTR-0206`, `BNK-000866`); `ORD-01267` (`CTR-0385`, `BNK-001641`) | `ORD-00799`: **`COMMISSION_NOT_ACCRUED` · `P3`** (`1,248,160 VND` settled, `0 VND` TikTok loss, `137,200 VND` open AR, 2-signer journal; same on `ORD-00315`).<br>`ORD-01267`: **`FEE_OVERCHARGE` · `P2`** (`+33,128 VND` claim). | Per Appendix A (`1,372,000 + 40,000 subsidy - 137,200 - 26,640 = 1,248,160 VND`): separates internal AR/GL unaccrued fees where full cash landed from genuine gateway fee overcharges. |

### The Two Merchant Views (`MCH-018` vs `MCH-011`) & Role Perspectives

| Metric | `MCH-018` Organic Góc Bếp (Grocery · Đà Nẵng) | `MCH-011` Denim Dust Studio (Fashion · HCMC) |
| :--- | :--- | :--- |
| **Profile & Bank** | Small Company · POS + WEB · TPBank `****9514` | Medium Company · WEB + SHOPEE + TIKTOK · Vietcombank `****9703` |
| **Orders & Match Rate** | `59` orders (`51` ok, `8` exc) · **`86.44%`** | `59` orders (`51` ok, `8` exc) · **`86.44%`** |
| **GMV / Expected / Received** | `13,508,000` / `13,799,085` / `10,435,640 VND` | `57,444,000` / `52,986,343` / `48,456,219 VND` |
| **Open Exposure / Verified Rev** | **`1,853,890 VND`** / `11,945,195 VND` | **`3,558,632 VND`** (`+118,538` signed) / `49,427,711 VND` |
| **Deductions / Effective Fee / Speed** | `255,915 VND` (**`1.89%`**) · **`2.7 days`** | `4,173,850 VND` (**`7.27%`**) · **`3.9 days`** |
| **Non-Sales & Period Offsets** | **1 AML Alert:** `80,000,000 VND` owner top-up (`BNK-000865`) | `0` AML; **`-1,800,000 VND`** Shopee ad offsets (`STL-00372-014`, `STL-01628-009`) |
| **Market-First VPBank Fit** | KEEP COD + NEOBiz; CHANGE QR/E-wallet/Card | KEEP Marketplace/COD + NEOBiz; CHANGE QR/E-wallet; ADD SoftPOS |

- **Shop Staff View (`merchant_accountant` / `merchant_owner`):** Single-tenant ledger, SSE 8-tool AI inspection, 6-channel Insights, Maker-Checker Approvals, Owner-only Consent switches.
- **VPBank RM View (`bank_rm` on `/portfolio`):** 40-merchant health surveillance, Market-First VPBank rail opportunities, 29 AML mixed-cashflow flags, and consent-gated SME lending revenue (locked OFF by default).

### Verified Security, Guardrail & Data Edge Cases
1. **Cross-Tenant Snooping (`HTTP 403`):** `MCH-018` querying `MCH-011` (including Pre-SSE gate) blocked and logged (`cross_tenant_access_blocked`).
2. **Unauthorized Consent Toggle (`HTTP 403`):** `bank_rm` / accountant blocked from modifying consent (`unauthorized_consent_toggle_blocked`).
3. **Maker-Checker Self-Approval & Non-Owner L2 (`HTTP 409`):** Same signer or non-owner blocked at Step 2 (`maker_checker_self_approval_blocked`).
4. **Premature Claim on Wait Order (`HTTP 422`):** `POST /approvals` rejects `ORD-02186` (`IN_TRANSIT`); `investigate-stream` returns 200 `NO_ACTION_WAIT`.
5. **Blank Reject Note / Blank `proof_ref` (`HTTP 422`):** Enforced by `DomainValidationError`; unapproved closure blocked with `HTTP 409`.
6. **Write-Tool Sandbox Breach (`HTTP 400`):** 15-verb `WRITE_VERB_DENYLIST` raises `ToolNotAllowedError`.
7. **Order Mapping & Fuzzy Bank Transfer:** Detects `provider_order_ref` clash (`ORD-00219`, `+178,000 VND`) and ranks blank-memo transfer candidates (`ORD-00186`).
8. **14-Day* Chargeback Tracking:** Flags `BNK-000920` on `ORD-00020` with illustrative baseline deadline `2026-10-16` and 3 required card-scheme documents.
9. **Prompt Injection & Numeric/Citation Drift (`GR-03`/`GR-04`/`GR-06`):** Isolates `<untrusted_user_question>` and `ops_tickets`, restores Python VND figures, strips fake IDs, and abstains when confidence `< 0.5`.
10. **Zero-Key / Upstream LLM Outage (`UpstreamLLMError`):** Transparently falls back to the Deterministic 8-Tool Engine over SSE with zero downtime.

---

## 4. Team IDA MCP
- **Phan Văn Mạnh** — Product Owner
- **Ngô Đình Nhật Anh** — Project Manager
- **Nguyễn Lê Gia Huy** — Business Analyst
- **Nguyễn Việt Hưng** — Developer
- **Nguyễn Đăng Khoa** — Tester
- **Trịnh Khang Huy** — Mentor

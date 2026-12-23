# RevGuard — AI Merchant Revenue Assurance Agent (VPBank Hack4Biz 2026)

RevGuard reconciles sales, receipts and ledger entries across six collection channels. Python owns the amounts and dates. An optional read-only assistant explains exceptions; people approve actions. This is a hackathon MVP, not a bank production system.

- **GitHub Repository:** https://github.com/Nhatanhngo1412-gif/merchant-revenue-assurance-agent
- **Local FastAPI Swagger & OpenAPI:** `http://127.0.0.1:8000/api/v1/docs` · `/api/v1/openapi.json`
- **Live Agent Prompt & Tool Parity Spec:** `http://127.0.0.1:8000/api/v1/agent/spec`
- **Docker Unified Web + API Proxy:** `http://127.0.0.1:3000`
- **Submission revision:** Check `git rev-parse HEAD` on branch `production` (recorded verbatim in `IDA MCP_Source Code.txt`; synced to `main` via PR).
---

## 1. Setup & Run Steps

### Option A - 100% local on-premise architecture for banks
Run FastAPI and PostgreSQL 16 alongside a bank-hosted Ollama or vLLM server. The commands below provision a connected development host. An isolated installation needs pre-staged images, dependencies and weights, an outbound network policy and a separate traffic verification. Selecting the local preset alone does not enforce isolation.

```bash
# Use the Compose defaults; remove any cloud LLM overrides from the shell first.
# Build and start PostgreSQL 16, FastAPI, React and Ollama.
docker compose -f deployment/docker-compose.yml --profile local-llm up -d --build
# Pull local OpenAI-compatible tool-calling model once inside Ollama container:
docker exec -it revguard-ollama-local ollama pull qwen2.5:7b-instruct
```
- `ALLOW_PRIVATE_LLM_ENDPOINTS=true` is enabled in Docker On-Premise mode so `http://ollama:11434/v1` (or internal vLLM/TGI VPC endpoints) works under `APP_ENV=production` while cloud metadata IPs (`169.254.169.254`) remain blocked.
- In Compose use the backend service URL `http://ollama:11434/v1` with `qwen2.5:7b-instruct`, not the loopback address of the backend container. Confirm the model in Settings before running a case.

### Option B - One-minute local start after dependencies are installed

```bash
# Python 3.11+ and Node.js 22 or later. Run from the repository root (optional: copy .env.example to .env).
make setup
# Windows without make:
# Windows PowerShell: python -m venv .venv; .venv\Scripts\pip install -r backend/requirements.txt; npm --prefix frontend ci

# 2. Terminal 1 — Start FastAPI backend (auto-seeds 40 merchants / 2,400 orders)
# Windows: .venv\Scripts\python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
make dev-be
# -> http://127.0.0.1:8000/api/v1/docs

# 3. Terminal 2 — Start React 19 + Vite frontend
# Windows: npm --prefix frontend run dev
make dev-fe
# -> http://127.0.0.1:5173
```

### Connecting Official LLM APIs or Local Ollama (No 3rd-Party Proxy)
Open **AI Settings** (`/settings`) and select one of these modes:
1. **Local 100% (Ollama / vLLM)**: run `ollama pull qwen2.5:3b` and start `ollama serve` if the local service is not already running. Use `http://localhost:11434/v1`, model `qwen2.5:3b`, no cloud key. A custom VPC endpoint must support OpenAI-compatible tool calls.
2. **Official cloud APIs**: OpenAI, Google Gemini or DeepSeek. This is an alternative to local inference, not part of the bank-only design. Browser keys are session-scoped.
3. **Offline Python**: deterministic reconciliation without independent AI opinions.

For the local Worker, start FastAPI on `127.0.0.1:8000` (or configure `REVGUARD_API_ORIGIN` to an approved FastAPI origin for a deployed Worker; returns HTTP `503` if that configured origin is unreachable). Standalone Cloudflare D1 edge mode runs channel advisory and Owner Q&A directly via `frontend/worker/decisionEngine.ts` (`runChannelAdvisoryEngine`, `runOwnerQaEngine`) with matching `v2.2-hack4biz` prompts and `"chưa về"` in-transit safeguards.

### Repository Structure
```text
├── backend/       FastAPI v1 API, deterministic integer-VND math, SQLite/PG16 repos, 29 pytest checks
├── frontend/      React 19 + Vite + TypeScript UI, Cloudflare Worker + D1 edge parity, 6 Vitest checks
├── deployment/    Docker Compose (PostgreSQL 16, FastAPI, React, optional Ollama), Makefile, init.sql
├── prompt/        Prompt_Engineering_Doc.md (verbatim v2.2-hack4biz 3-prompt registry + eval results)
├── docs/          BRD v2.2, Use Cases & User Stories, OpenAPI, architecture, diagrams, design specs
├── scripts/       run_ai_eval.py (live local Ollama / official API business-case evaluation harness)
└── dataset/       Official Round 2 synthetic sandbox CSVs (40 shops, 2,400 orders) & rules docs
```

---

## 2. Meaningful AI & Type-Safe Decision Layer (`decision_layer.py`)

Beyond deterministic math, the AI Agent executes **4 genuinely meaningful, type-safe tasks** validated by Python:
1. **Channel advice** (`ChannelAdvisoryDecision`): compare provider_metrics by shop. Keep sound providers (`KEEP_CURRENT`) or reduce dependency on expensive rails (`REDUCE_OR_DROP`). Present the market choice before conditional VPBank alternatives. Python checks recognized monetary figures and rates; a human should review the explanation.
2. **Unclear Match Resolution (`UnclearMatchDecision` — e.g. `ORD-00186`):** Python lists candidate unmatched bank transfers; AI selects the best candidate, cites evidence (amount, booking date, PII-masked sender) + confidence score, and routes to **human confirmation**.
3. **Root Cause Second Opinion (`RootCauseSecondOpinion`):** Python locks the accounting system-of-record verdict, while AI gives an independent second opinion from `ops_tickets`, `payments`, and `assumed_card_rail`. Any disagreement automatically sets `escalate_to_human = true` and logs `ai_root_cause_disagreement_escalated` in `audit_log`.
4. **Owner Q&A (`POST /api/v1/merchants/{id}/ask-owner` & Right-Side Floating Assistant Dock):** Plain-Vietnamese multi-turn Q&A with clickable `ORD-` evidence chips, dynamic per-order lookup (including `IN_TRANSIT`, `DUPLICATE_CAPTURE`, `CHARGEBACK`, and AML/non-sales lines like `BNK-000865`), real 7-day calendar week comparisons (explicitly framing lower recent-week receipts with active `IN_TRANSIT` orders as **"chưa về"** — not arrived yet, never as lost cash), and deterministic guardrails (`GR-01` cross-shop block, `GR-03` VND/P0/in-transit wording enforcement, `GR-04` authentic record ID verification, `GR-06` prompt-injection block).

---

## 3. Business Assumptions & Explicit MVP Limitations

### Business Assumptions
1. **Standard Reconciliation Cut-Off (`as_of_date = 2026-12-02`):** Locked to the official dataset date so overdue counts and payouts are 100% reproducible.
2. **Vietnam 2026 Business Calendar & Dynamic Contract `cutoff_hour`:** Monday–Friday excluding `02/09/2026` National Day (`03/09/2026` is a business day). Cut-off hours are **read dynamically from each contract row** in `merchant_provider_contracts.csv` (verified distribution across all 465 contracts: `15:00` = 40 contracts, `17:00` = 389 contracts, `24:00` = 36 contracts — **NOT hardcoded to 17:00**).
3. **Double Charge Refund Clarity (`ORD-00373`):** Customer was charged twice (`2 × 931,000 VND = 1,862,000 VND`). RevGuard explicitly separates:
   - **Customer Gross Refund (mandatory):** `931,000 VND` (customer must receive the full duplicate charge back).
   - **Merchant Net Over-Collected:** `922,807 VND` (actual excess settled to bank after VNPAY's 88 bps fee).
   - **Duplicate Gateway Fee (`8,193 VND`):** Disputed with VNPAY for fee reversal under duplicate-capture rules (otherwise borne per merchant/acquirer contract terms).
4. **Opt-In Consents (`VPBANK_PRODUCT_FIT` & `SME_LENDING_VERIFIED_REVENUE`):** Both secondary data-use consents default to **OFF (`0`)** at seed time — neither is pre-enabled by `system:seed`. Only `merchant_owner` can opt in (`HTTP 403` for `bank_rm` or accountant).
5. **Sandbox `withholding_bps = 150`:** Synthetic sandbox contract deduction, NOT a statutory Vietnamese tax rate. Official VPBank fee schedules are not in the sandbox; SME lending revenue sharing is **Roadmap** only.
6. **Appendix A 50/50 Practice Set Parity:** `evaluate_practice_t2_payouts` achieves **50/50 (100.00%)** exact parity on `practice_t2_payouts.csv` (leaving net/payout date blank when there is no successful capture or carrier-confirmed COD collection). In the UI ledger table (`reconciled_orders`), those uncaptured exception rows display a reference contractual net solely to quantify `open_exposure_vnd` for operator triage.

### Explicit MVP Limitations (Transparent Disclosure)
1. **Demo Role Switcher (not real authentication):** `X-RevGuard-Merchant` and `X-RevGuard-Role` simulate four roles and forty shops. Production must derive the actor and merchant from validated OIDC JWT claims. This integration is not included.
2. **Ephemeral `/tmp` SQLite on Serverless Cloud vs. Persistent PostgreSQL 16:** If deployed to serverless platforms (e.g. Vercel `/tmp/revguard.db`), SQLite re-seeds on cold start so audit/consent timestamps reset on restart. For persistent, trigger-protected immutable audit trails (`trg_audit_log_immutable`), deploy via **Docker Compose + PostgreSQL 16** (`deployment/docker-compose.yml`).
3. **Read-Only Action Boundary (By Design):** Per `BR-01`, the AI Agent has `8` read-only tools and `0` write tools (`HTTP 400 ToolNotAllowedError` on any write verb). All refunds, partner claims, and accounting entries require human approval (2-level Maker-Checker for `P0`, book adjustments, or `> 1,000,000 VND`).

---

## 4. Testing & Verification

Latest verified automated run: **Backend** `29/29 pytest passed` + `ruff check app tests` (`0` errors) · **Frontend** `eslint src tests` (`0` errors) + `6/6 Vitest passed` + `tsc -b && vite build` (`0` errors).

```bash
(cd backend && pytest -v && ruff check app tests)
(cd frontend && npm run lint && npm run build && npm test -- --run)
# Run from the root in a shell with the Python environment activated:
ALLOW_PRIVATE_LLM_ENDPOINTS=true LLM_MODEL=qwen2.5:3b LLM_BASE_URL=http://localhost:11434/v1 LLM_API_KEY=ollama-local python scripts/run_ai_eval.py --business-only
```

### The Four Core Situations (Case Section 7)

| Situation & Order | Exact Source Records | System & AI Finding | Why It Is Right |
| :--- | :--- | :--- | :--- |
| **1. Overdue COD Cash Loss**<br>`ORD-00047` (`MCH-018`) | `ORD-00047`, `CTR-0211` (J&T COD, `cutoff_hour=17`, 7 BD), `PAY-000045`, `SHP-000003`, `JNL-00047` | **`COD_NOT_REMITTED` · `P1`**. Net `418,460 VND`, received `0 VND`, open gap **`+418,460 VND`**. | Placed `02/09/2026` (National Day) → `03/09` + 7 BD = due `14/09`, grace `15/09`. Overdue 78 days at `02/12/2026`. |
| **2. Customer Money Risk (Double Charge)**<br>`ORD-00373` (`MCH-011`) | `ORD-00373`, `CTR-0121` (88 bps), `PAY-000368` & `PAY-000369`, `STL-00203`, `BNK-000512` | **`DUPLICATE_CAPTURE` · `P0`**. Refund customer **`931,000 VND`** (gross), merchant net excess `922,807 VND`, claim **`8,193 VND`** duplicate fee from VNPAY. Forces **2-level Maker-Checker**. | Separates customer refund (`931,000`) from merchant net (`922,807`) and duplicate gateway fee (`8,193`). |
| **3. No False Alarm After Contract Cut-Off**<br>`ORD-02186` (`MCH-018`) | `ORD-02186` (`2026-11-21 18:58`), `CTR-0210` (`cutoff_hour=17`, 7 BD), `PAY-002183`, `SHP-000136` | **`IN_TRANSIT` · `P4` (`NO ACTION / WAIT`)**. Open gap **`0 VND`**, `claim_draft_vi = ""`, claim blocked (`HTTP 422`). | Saturday after `17:00` → Monday `23/11` + 7 BD = due `02/12`, grace `03/12`. Not overdue at `02/12/2026`. |
| **4. Bookkeeping Gap vs. Partner Fee Overcharge**<br>`ORD-00799` / `ORD-00315` vs `ORD-01267` | `ORD-00799` (`CTR-0129`, `STL-00635`, `BNK-000525`); `ORD-01267` (`CTR-0385`, `BNK-001641`) | `ORD-00799`: **`COMMISSION_NOT_ACCRUED` · `P3`** (`0 VND` partner loss, internal GL entry). `ORD-01267`: **`FEE_OVERCHARGE` · `P2`** (`+33,128 VND` claim). | Separates internal accounting accrual gaps where full cash landed from true gateway fee overcharges. |

### Two Merchant Views (`MCH-018` vs `MCH-011`) & Shop-Specific Channel Advice (`MCH-005`)
- **`MCH-018` (Organic Góc Bếp · Grocery · Da Nang):** `59` orders, match rate `86.44%`, effective fee `1.89%`, 1 AML owner top-up (`80,000,000 VND`, `BNK-000865`). Receives shop-specific advice (prioritizes COD leakage + AML separation, `KEEP_CURRENT` on clean channels).
- **`MCH-011` (Denim Dust Studio · Fashion · HCMC):** `59` orders, match rate `86.44%`, effective fee `7.27%`, `-1,800,000 VND` Shopee ad offsets (`STL-00372-014`).
- **`MCH-005` (Bánh Mì 1986 · F&B · Da Nang · High Marketplace Fee ~26.9%):** Flags `REDUCE_OR_DROP` on high-fee marketplace channel first instead of repeating identical VPBank ads.

### Edge Cases Verified
1. **Cross-Tenant Snooping (`HTTP 403`)** & **Unauthorized Consent Toggle (`HTTP 403`)**.
2. **Maker-Checker Self-Approval (`HTTP 409`)**, **Premature Claim on Wait Order (`HTTP 422`)**, **Write-Tool Breach (`HTTP 400`)**.
3. **Unclear Match (`ORD-00186`):** AI selects best blank-memo transfer candidate with amount/date/masked-sender evidence & confidence for human confirmation.
4. **Guardrail regression:** the integration suite uses controlled responses to check restoration and intervention reporting. See [the prompt document](prompt/Prompt_Engineering_Doc.md) for the separate, measured local business evaluation.
5. **100% Local On-Premise Mode (`ALLOW_PRIVATE_LLM_ENDPOINTS=true`):** Enables `http://localhost:11434/v1` / `http://ollama:11434/v1` under `APP_ENV=production` while blocking cloud metadata IPs (`169.254.169.254`).

---

## 5. Team IDA MCP
- **Phan Van Manh** - Product Owner
- **Ngo Dinh Nhat Anh** - Project Manager
- **Nguyen Le Gia Huy** - Business Analyst
- **Nguyen Viet Hung** - Developer
- **Nguyen Dang Khoa** - Tester
- **Trinh Khang Huy** - Mentor

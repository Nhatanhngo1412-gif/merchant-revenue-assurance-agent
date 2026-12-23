# RevGuard — Use Cases & User Stories (v2.2)

VPBank Hack4Biz 2026 | Topic 2 | Team IDA MCP | Deliverable #4

Synchronized with `BRD v2.2`, `PROMPT_VERSION = "v2.2-hack4biz"` (3 System Prompts), and the live FastAPI + React 19 MVP, including **Per-Shop Channel Ranking (`UC-08`/`US-09`)**, **Root-Cause Second Opinion (`UC-09`/`US-14`)**, and **Household Owner Q&A with `"Chưa về"` In-Transit Safeguard (`UC-10`/`US-15`)**.

## Part 1 — Use Case Catalogue (`UC-01` to `UC-10`)

| UC ID | Use Case Title | Primary Actor | Linked FR/BR | Summary |
| :--- | :--- | :--- | :--- | :--- |
| **UC-01** | Ingest & Normalize Multi-Channel Batch | Shop Accountant | `FR-01, FR-03` | Load 18 official BTC tables (or 15-file folder/Excel), trim keys, resolve provider_order_ref clashes, and isolate non-sales AML lines. |
| **UC-02** | Compute Contractual Net & Dynamic Payout Dates | Python Engine (0% LLM) | `FR-02, BR-05` | Apply date-effective fee bps, dynamic contract cutoff_hour (15/17/24), VN 2026 calendar (02/09 holiday), 7-BD COD SLA, and 1 grace day (50/50 parity). |
| **UC-03** | Classify 22 Root Causes & Lock In-Transit Orders | Python Engine / Ops | `FR-04, BR-09` | Separate P0 buyer over-collection, P1 COD/14d Chargebacks, P2 fee leaks, P3 book gaps, and P4 IN_TRANSIT Wait orders (HTTP 422 claim lock). |
| **UC-04** | Investigate Exception via 8 Read-Only AI Tools | Accountant / Auditor | `FR-06, BR-01` | Stream 8 read-only tool calls over SSE under Decree-13 PII masking and 6 guardrails (GR-01..GR-06) to draft evidence-cited claims or journals. |
| **UC-05** | Resolve Blank-Memo Bank Transfer Candidates | Accountant / Recon | `FR-07, BR-02` | Rank fuzzy bank-statement candidates (e.g. ORD-00186 -> BNK-001779, 734,000 VND, 99%) via UnclearMatchDecision with mandatory human confirmation. |
| **UC-06** | Enforce Two-Level Maker-Checker & Proof Closure | Accountant L1 & Owner L2 | `FR-05, BR-03` | Require 2 independent signers (HTTP 409 on self-approval) for > 1M VND, P0 buyer refunds (ORD-00373 931K/922.8K/8.2K), or book edits; close with proof_ref. |
| **UC-07** | Govern Opt-In Consents & Audit 40-Shop RM Portfolio | Shop Owner / VPBank RM | `FR-09, FR-10` | Keep VPBANK_PRODUCT_FIT & SME_LENDING_VERIFIED_REVENUE OFF by default (HTTP 403 for RM/Accountant); log all events to append-only PostgreSQL 16. |
| **UC-08** | Rank Channels Per Shop & Per Provider [NEW v2.2] | Shop Owner / VPBank RM | `FR-08, Sec 6.3` | Compute per-shop provider_metrics to rank active channels (KEEP_CURRENT, SWITCH_PROVIDER, REDUCE_OR_DROP >=15% e.g. MCH-005 26.90%), Market-First before VPBank. |
| **UC-09** | Evaluate Independent Root-Cause Second Opinion [NEW v2.2] | Reviewer / Auditor | `FR-06, BR-02` | AI cross-checks ops_tickets & payment logs in RootCauseSecondOpinion; conflict sets escalate_to_human=true & logs ai_root_cause_disagreement_escalated (Python unchanged). |
| **UC-10** | Ask Household Owner Q&A ('Chưa về' Guard) [NEW v2.2] | Household Shop Owner | `FR-06, FR-08` | Answer everyday Vietnamese questions in Right-Side Chat Dock; frame negative recent-week deltas with IN_TRANSIT orders (MCH-018 998,717 VND) as 'chưa về', never as loss. |

## Part 2 — User Stories & Acceptance Criteria (`US-01` to `US-15`)

### `US-01` — Import a trading day (`FR-01 / FR-03`)
- **Story:** As an accountant, I want to load a complete multi-file BTC batch or Excel sheet so I can see missing receipts for one shop.
- **Acceptance Criteria:** Given a supported batch, trim whitespace keys, resolve provider_order_ref conflicts (ORD-00219), isolate non-sales AML credits (BNK-000865 80M VND), and scope strictly to the active merchant_id.
### `US-02` — Calculate the contractual due date (`FR-02 / BR-05`)
- **Story:** As an accountant, I want exact payout dates under each contract's effective fees and calendar so I know when a carrier is truly late.
- **Acceptance Criteria:** Achieve 50/50 on practice_t2_payouts.csv. For ORD-00047 (MCH-018, 02/09 holiday), roll to 03/09 + 7 BD = due 14/09, grace 15/09; flag +418,460 VND COD_NOT_REMITTED (78 days overdue).
### `US-03` — Separate real partner loss from bookkeeping gaps (`FR-04 / BR-03`)
- **Story:** As a finance lead, I want to send external claims only for real cash shortfalls and route unaccrued fees internally.
- **Acceptance Criteria:** ORD-01267 (MCH-033): +33,128 VND FEE_OVERCHARGE partner claim. ORD-00799 (MCH-011) & ORD-00315 (MCH-018): 0 VND partner loss (full payout landed); route 2-signer internal AR/GL journal adjustment.
### `US-04` — Prevent premature claims (NO_ACTION_WAIT) (`FR-02 / FR-05`)
- **Story:** As an operations reviewer, I want orders still within SLA + grace locked against false claims.
- **Acceptance Criteria:** Given ORD-02186 (Sat 21/11 18:58 post-17:00 -> due 02/12, grace 03/12), classify IN_TRANSIT (P4), show 0 VND open exposure, keep claim_draft_vi empty, disable claim CTA, and reject POST /approvals with HTTP 422.
### `US-05` — Protect customer money first on duplicate charges (`FR-04 / FR-05`)
- **Story:** As a shop owner, I want full duplicate charges returned to the buyer first while disputing the extra gateway fee separately.
- **Acceptance Criteria:** For ORD-00373 (MCH-011, P0 DUPLICATE_CAPTURE): mandate 931,000 VND gross buyer refund, display 922,807 VND net bank excess, and open an 8,193 VND duplicate-fee claim with VNPAY under 2-level Maker-Checker.
### `US-06` — Enforce independent two-person Maker-Checker (`FR-05 / BR-03`)
- **Story:** As an owner/checker, I want to block the same person from approving both steps on high-risk actions.
- **Acceptance Criteria:** For > 1,000,000 VND, P0 buyer money, or book adjustments, block repeat signers or non-owner L2 sign-offs with HTTP 409 MakerCheckerConflictError; require external proof_ref (>=3 chars) to close.
### `US-07` — Confirm unclear blank-memo bank transfers (`FR-07 / BR-02`)
- **Story:** As an accountant, I want ranked bank-statement candidates for transfers missing an order memo without risking double collection.
- **Acceptance Criteria:** For ORD-00186 (MCH-036): surface BNK-001779 (734,000 VND, 08/09/2026, masked sender MAI A. ***, 99% confidence) via UnclearMatchDecision, restore top candidate on invalid LLM ID, and enforce requires_human_confirmation=true.
### `US-08` — Inspect 8-tool read-only evidence & guardrails (`FR-06 / FR-09`)
- **Story:** As an internal auditor, I want to see every tool call and guardrail check behind an AI proposal.
- **Acceptance Criteria:** Stream all 8 read-only tools (0 write tools; HTTP 400 on write verbs), render 6 guardrail pills (GR-01..GR-06), verify prose VND/% numbers against Python truth, and abstain if confidence < 0.5.
### `US-09` — Per-shop & per-provider channel ranking [NEW v2.2] (`FR-08 / Sec 6.3`)
- **Story:** As a shop owner or Bank RM, I want channels ranked using each shop's actual provider metrics rather than a generic static ad table.
- **Acceptance Criteria:** Compute per-shop provider_metrics (orders, effective_fee_pct, match_rate_pct, avg_settlement_days, leakage_vnd) in ChannelAdvisoryDecision. Allow KEEP_CURRENT on healthy rails (e.g. 0% Cash); flag REDUCE_OR_DROP when effective fee >= 15% (e.g. MCH-005 ShopeeFood 26.90% ranked #1); show #1 Market-First choice before conditional VPBank alternatives without reusing sandbox fees.
### `US-10` — Verify immutable audit history & prompt parity (`FR-09 / BR-04`)
- **Story:** As an auditor, I want tamper-evident logs and live verification of all three v2.2 system prompts.
- **Acceptance Criteria:** Record timestamped actor, rule_version (btc-v2.2-int-vnd), prompt_version (v2.2-hack4biz), and intervention codes in append-only PostgreSQL 16 (trg_audit_log_immutable); inspect all 3 prompts via GET /api/v1/agent/spec.
### `US-11` — Control default-OFF secondary data consents (`FR-10 / BR-10`)
- **Story:** As a shop owner, I want exclusive opt-in control over VPBank product-fit personalization and Roadmap SME lending data sharing.
- **Acceptance Criteria:** Seed both VPBANK_PRODUCT_FIT and SME_LENDING_VERIFIED_REVENUE as OFF (0) across all 40 shops. Block accountant and Bank RM toggles with HTTP 403 + unauthorized_consent_toggle_blocked audit log.
### `US-12` — Export PII-masked CSV & SHA-256 evidence packs (`FR-11 / BR-08`)
- **Story:** As an accountant, I want to export clean discrepancy tables and single-order claim bundles for external partners.
- **Acceptance Criteria:** GET /export.csv and GET /evidence-pack enforce tenant isolation (HTTP 403 cross-shop), mask all buyer PII under Decree 13 / Law 91, and embed an integrity_sha256 digest.
### `US-13` — Apply dynamic contract settlement cut-offs (`FR-02 / BR-05`)
- **Story:** As a reconciliation analyst, I want each order evaluated against its contract's exact cutoff_hour rather than a hardcoded timestamp.
- **Acceptance Criteria:** Read cutoff_hour dynamically across all 465 contracts (15:00 = 40, 17:00 = 389, 24:00 = 36) and apply business-day roll-over before adding sla_business_days + 1 grace day.
### `US-14` — Independent root-cause second opinion [NEW v2.2] (`FR-06 / BR-02`)
- **Story:** As a reviewer, I want an independent AI second opinion on root causes that escalates conflicts without touching accounting books.
- **Acceptance Criteria:** Validate RootCauseSecondOpinion (strict=True). If agrees_with_python is false, keep Python's root_cause_code and VND exposure intact, set opinion_status='DISAGREED_ESCALATED' and escalate_to_human=true, show an escalation banner, and log ai_root_cause_disagreement_escalated. When offline, return NOT_EVALUATED (never fake agreement).
### `US-15` — Household owner Q&A with 'chưa về' guard [NEW v2.2] (`FR-06 / FR-08`)
- **Story:** As a household shop owner, I want to ask 'Sao tuần này tôi nhận ít tiền hơn?' in plain Vietnamese without mistaking in-transit payouts for lost money.
- **Acceptance Criteria:** POST /api/v1/merchants/{id}/ask-owner & Right-Side Chat Dock compare two adjacent 7-day order-date cohorts under HouseholdOwnerAnswer. When recent-week receipts are lower while recent orders are IN_TRANSIT (e.g. MCH-018: 25/11–01/12 settled 0 VND with 5 orders = 1,390,879 VND IN_TRANSIT vs. 18/11–24/11 settled 998,717 VND), explicitly explain the 998,717 VND difference as 'chưa về' (not arrived yet / still in transit), never as lost cash, while separating older overdue exposure (1,853,890 VND, ORD-00047).

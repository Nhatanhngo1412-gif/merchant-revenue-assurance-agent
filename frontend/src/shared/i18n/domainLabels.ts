import { formatSignedExposureVnd, formatVnd } from "../format/vnd";
import { hasVietnameseText as hasVietnamese } from "./activeLocale";

const REQUIRED_DOCUMENT_EN: Record<string, string> = {
  "Hóa đơn bán hàng / chứng từ giao dịch gốc (POS hoặc cổng Ecom)":
    "Original sales invoice / transaction receipt (POS or E-commerce gateway)",
  "Bằng chứng giao hàng thành công có xác nhận nhận hàng (POD)":
    "Proof of successful delivery with proof of delivery (POD)",
  "Nhật ký đối chiếu giao dịch cổng thanh toán và trao đổi với chủ thẻ":
    "Payment gateway reconciliation log and cardholder correspondence",
};

export function trRequiredDocuments(docs: string[], locale: "vi" | "en"): string[] {
  if (locale === "vi") return docs;
  return docs.map((doc) => {
    const mapped = REQUIRED_DOCUMENT_EN[doc.trim()];
    if (mapped) return mapped;
    // Never leak untranslated Vietnamese prose into the English UI.
    return /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i.test(doc)
      ? "Supporting transaction evidence"
      : doc;
  });
}

/**
 * Bilingual helpers for translating backend domain labels and synthesizing
 * exact structured English descriptions when `locale === "en"`, while
 * preserving 100% original Vietnamese output when `locale === "vi"`.
 */

export function cleanEmDash(text: string | null | undefined): string {
  return (text ?? "").replace(/\s*\u2014\s*/g, " · ");
}

const CHANNEL_EN_MAP: Record<string, string> = {
  "COD (Giao vận)": "COD Delivery",
  "COD Giao vận": "COD Delivery",
  "Giao hàng thu hộ": "COD Delivery",
  "Ví điện tử & QR cổng": "E-Wallet & Gateway QR",
  "Ví điện tử": "E-Wallet",
  "Thẻ (POS & Web)": "Card (POS & Web)",
  "Thẻ POS/Web": "Card (POS / Web)",
  "Thẻ POS / Web": "Card (POS / Web)",
  "Quẹt thẻ POS / Web": "Card (POS / Web)",
  "VietQR & Chuyển khoản": "VietQR & Bank Transfer",
  "VietQR & CK": "VietQR & Transfer",
  "Chuyển khoản VietQR": "VietQR & Bank Transfer",
  "Sàn TMĐT": "E-Commerce Marketplace",
  "Sàn TMĐT & Giao đồ ăn": "Marketplace & Food Delivery",
  "Sàn thương mại điện tử": "E-Commerce Marketplace",
  "Tiền mặt tại quầy": "In-Store Cash",
  "Tiền mặt": "In-Store Cash",
  "Tài khoản nhận doanh thu (AML)": "Revenue Bank Account (AML)",
};

const PRIORITY_WORD_EN: Record<string, string> = {
  Cao: "High",
  "Trung bình": "Medium",
  Thấp: "Low",
};

const OWNER_EN_MAP: Record<string, string> = {
  "Kế toán cửa hàng": "Store Accountant",
  "Kế toán": "Store Accountant",
  "Giao vận": "Carrier Operations (COD)",
  "Vận hành giao vận (COD)": "Carrier Operations (COD)",
  "Vận hành thanh toán": "Payment Operations",
  "Vận hành thanh toán / cổng": "Payment Operations",
  "Đối soát cổng TT": "Payment Gateway Ops",
  "Đối soát cổng thanh toán": "Payment Gateway Ops",
  "Đối soát ngân hàng": "Bank Reconciliation",
  "Quản lý sàn": "Marketplace Operations",
  "Vận hành sàn TMĐT": "Marketplace Operations",
  "Vận hành cửa hàng": "Store Operations",
  "Chủ cửa hàng": "Store Owner",
  "Chủ quán": "Store Owner",
  "Thu ngân & Kế toán": "Cashier & Accountant",
  "Vận hành": "Operations",
  "Không cần xử lý": "No action needed",
};

const BUSINESS_TYPE_EN_MAP: Record<string, string> = {
  "Hộ kinh doanh": "Household Business",
  "Doanh nghiệp": "Enterprise",
  "Hộ cá thể": "Sole Proprietor",
};

const INDUSTRY_EN_MAP: Record<string, string> = {
  "Ẩm thực": "Food & Beverage",
  "Thời trang": "Fashion",
  "Tạp hóa": "Groceries",
  "Mỹ phẩm": "Beauty & Cosmetics",
  "Nhà thuốc": "Pharmacy",
  "Điện máy và phụ kiện": "Electronics & Accessories",
  "Mẹ và bé": "Mother & Baby",
  "Cửa hàng tiện lợi": "Convenience Store",
};

export function trIndustry(value: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(value);
  const mapped = INDUSTRY_EN_MAP[value.trim()];
  if (mapped) return mapped;
  return hasVietnamese(value) ? "Retail" : cleanEmDash(value);
}

const CATEGORY_EN_MAP: Record<string, string> = {
  "Lãi tiền gửi ngân hàng": "Bank Deposit Interest",
  "Phí duy trì tài khoản": "Account Maintenance Fee",
  "Phí dịch vụ tài khoản": "Account Service Fee",
  "Chủ quán nạp vốn / tiền cá nhân": "Owner Capital / Personal Transfer",
  "Chủ cửa hàng tự nạp thêm vốn": "Owner Capital Top-Up",
  "Nạp vốn / tiền cá nhân trộn lẫn": "Owner Capital / Commingled Funds",
  "Chuyển khoản thiếu mã đơn / nguồn cá nhân": "Unmatched Transfer / Personal Source",
  "Hoàn thuế / Khác": "Tax Refund / Other",
};

const CATEGORY_ADVISORY_EN: Record<string, string> = {
  INTEREST: "Book as financial income, separate from sales revenue.",
  BANK_FEE: "Book as account management expense; do not deduct from orders.",
  OWNER_TOPUP:
    "Owner capital top-up (not sales revenue); move it to a dedicated business account such as VPBank NEOBiz.",
  UNIDENTIFIED_TRANSFER:
    "Fuzzy-match by amount, date and sender; keep personal cashflow out of the sales account.",
};

const DECISION_EN_MAP: Record<string, string> = {
  "Giữ kênh hiện tại": "Keep current",
  "Giữ nhà cung cấp hiện tại": "Keep current provider",
  "Đổi nhà cung cấp": "Switch provider",
  "Giảm tỷ trọng / Dừng": "Reduce or drop",
  "Giảm tỷ trọng / Tối ưu phí": "Reduce volume / Optimize fees",
  "Đổi / Đàm phán lại cổng": "Switch or renegotiate gateway",
  "Đổi hãng COD / Chuyển trả trước": "Switch COD carrier / Move to prepaid",
  "Giảm tỷ trọng hãng COD chậm": "Reduce slow COD carrier volume",
  "Đổi sang QR động": "Switch to dynamic QR",
  "Đổi thiết bị / ngân hàng acquirer": "Switch device / acquirer bank",
  "Bổ sung thanh toán không tiền mặt": "Add cashless payment",
  "Giữ kênh & Siết đối soát": "Keep channel & tighten reconciliation",
  "Tách dòng tiền cá nhân": "Separate personal cashflow",
  "Thêm kênh bổ trợ": "Add backup channel",
};

const TIMELINE_TITLE_EN: Record<string, string> = {
  "1. Đơn hàng bán ra": "1. Sales Order",
  "2. Thanh toán cổng / COD": "2. Gateway / COD Capture",
  "3. Quyết toán / Giao vận": "3. Settlement / Carrier",
  "4. Sao kê ngân hàng": "4. Bank Statement",
  "5. Sổ kế toán AR / GL": "5. AR / GL Subledger",
  "Đơn hàng bán ra": "Sales Order",
  "Thanh toán cổng / COD": "Gateway / COD Capture",
  "Quyết toán / Giao vận": "Settlement / Carrier",
  "Sao kê ngân hàng": "Bank Statement",
  "Sổ kế toán AR / GL": "AR / GL Subledger",
  "Đơn bán": "Sales Order",
};

const GUARDRAIL_NAME_EN: Record<string, string> = {
  "GR-01": "Single-Merchant Scope Lock",
  "GR-02": "Customer PII Masking",
  "GR-03": "Exact Integer VND Grounding",
  "GR-04": "Read-Only Tool Enforcement",
  "GR-05": "Mandatory Record Citation",
  "GR-06": "Maker-Checker Approval Gate",
};

const ROOT_CAUSE_EN: Record<string, string> = {
  DUPLICATE_CAPTURE: "Duplicate customer charge",
  CANCEL_NOT_REFUNDED: "Canceled order unrefunded",
  REFUND_NOT_SYNCED: "Unsynced refund ledger",
  COD_NOT_REMITTED: "Collected COD not remitted",
  FALSE_PAYMENT_SUCCESS: "Gateway marked paid without settlement",
  CHARGEBACK: "Card chargeback dispute",
  CASH_DRAWER_SHORT: "Daily cash drawer shortage",
  PROVIDER_HOLD: "Provider reserve hold",
  SETTLEMENT_LATE: "Late payout settlement",
  FEE_OVERCHARGE: "Contract fee overcharge",
  SHIPPING_OMITTED: "Omitted shipping subsidy/fee",
  PAYOUT_NETTING: "Prior-period payout netting",
  PARTIAL_PAYMENT: "Customer partial transfer",
  ORDER_MAPPING_ERROR: "Order reference mapping error",
  TRANSFER_UNMATCHED: "Unmatched bank transfer",
  STALE_FEE_SCHEDULE: "Stale fee schedule applied",
  FEE_NOT_ACCRUED: "Unaccrued processing fee",
  COMMISSION_NOT_ACCRUED: "Unaccrued platform commission",
  WITHHOLDING_NOT_ACCRUED: "Unaccrued withholding tax",
  PLATFORM_SUBSIDY_MISSING: "Missing platform voucher subsidy",
  IN_TRANSIT: "Within contractual settlement window",
  NONE: "Reconciled & matched",
};

export function pickText(
  locale: "vi" | "en",
  vi: string | null | undefined,
  en: string | null | undefined,
  fallback = "",
): string {
  if (locale === "vi") return cleanEmDash(vi ?? fallback);
  const enText = (en ?? "").trim();
  if (enText) return cleanEmDash(enText);
  const viText = (vi ?? fallback).trim();
  // Avoid leaking Vietnamese prose into the English UI when no translation exists.
  return /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i.test(
    viText,
  )
    ? ""
    : cleanEmDash(viText);
}

export function trChannel(label: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(label);
  const mapped = CHANNEL_EN_MAP[label];
  if (mapped) return mapped;
  return hasVietnamese(label) ? "Other sales channel" : cleanEmDash(label);
}

export function trBusinessType(value: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(value);
  const mapped = BUSINESS_TYPE_EN_MAP[value];
  if (mapped) return mapped;
  return hasVietnamese(value) ? "Business" : cleanEmDash(value);
}

export function trRootCauseName(
  code: string,
  nameVi: string | null | undefined,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(nameVi ?? code);
  const mapped = ROOT_CAUSE_EN[code];
  if (mapped) return mapped;
  const fallback = cleanEmDash(nameVi ?? code);
  return hasVietnamese(fallback) ? code : fallback;
}

export function trPriorityWord(word: string, locale: "vi" | "en"): string {
  if (locale === "vi") return word;
  const mapped = PRIORITY_WORD_EN[word];
  if (mapped) return mapped;
  return hasVietnamese(word) ? "Medium" : word;
}

const ACTOR_ROLE_EN: Array<[RegExp, string]> = [
  [/\(Kế toán\)/g, "(Accountant)"],
  [/\(Chủ cửa hàng\)/g, "(Store Owner)"],
  [/\(Chủ quán\)/g, "(Store Owner)"],
  [/\(Kiểm toán nội bộ\)/g, "(Internal Audit)"],
  [/\(Chuyên viên QHKH VPBank\)/g, "(VPBank RM)"],
];

/** Localizes the parenthetical role suffix in seeded actor names (person names stay intact). */
export function trActorName(name: string | null | undefined, locale: "vi" | "en"): string {
  const raw = (name ?? "").trim();
  if (locale === "vi") return raw;
  return ACTOR_ROLE_EN.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), raw);
}

export function trOwner(owner: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(owner);
  const mapped = OWNER_EN_MAP[owner];
  if (mapped) return mapped;
  return hasVietnamese(owner) ? "Store operations" : cleanEmDash(owner);
}

export function trCategory(cat: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(cat);
  const mapped = CATEGORY_EN_MAP[cat];
  if (mapped) return mapped;
  return hasVietnamese(cat) ? "Other" : cleanEmDash(cat);
}

export function trDecision(label: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(label);
  const mapped = DECISION_EN_MAP[label];
  if (mapped) return mapped;
  return hasVietnamese(label) ? "Review" : cleanEmDash(label);
}

export function trTimelineTitle(title: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(title);
  const mapped = TIMELINE_TITLE_EN[title];
  if (mapped) return mapped;
  return hasVietnamese(title) ? "Reconciliation stage" : cleanEmDash(title);
}

export function trTimelineDetail(detail: string, locale: "vi" | "en"): string {
  const cleaned = cleanEmDash(detail);
  if (locale === "vi") return cleaned;
  const translated = cleaned
    .replace(/(\d+)\s*đợt quyết toán/g, "$1 settlement batches")
    .replace(/Trong hạn quyết toán \(hạn ([^)]+)\)/g, "Within settlement SLA (due $1)")
    .replace(
      /Chuyển khoản trực tiếp vào tài khoản \(không qua bảng kê đối tác\)/g,
      "Direct transfer to bank account (no partner settlement batch)",
    )
    .replace(/Kiểm quỹ tiền mặt cuối ngày/g, "End-of-day cash drawer count")
    .replace(/(\d+)\s*dòng sao kê \(([^)]+)\)/g, "$1 bank statement lines ($2)")
    .replace(/Khớp mờ ([^\s(]+) \((\d+)%\)/g, "Fuzzy match $1 ($2%)")
    .replace(/Chờ ghi có ngân hàng/g, "Awaiting bank credit")
    .replace(/Không có giao dịch thành công/g, "No successful payment capture")
    .replace(/\((\d+) giao dịch\)/g, "($1 txn)")
    .replace(/Chưa có lệnh quyết toán quá hạn/g, "No settlement batch remitted (overdue)")
    .replace(/Chưa có lệnh quyết toán/g, "Awaiting settlement batch")
    .replace(/Chưa có báo có sao kê/g, "No bank credit posted yet")
    .replace(/Công nợ AR mở/g, "Open AR balance")
    .replace(/bút toán GL/g, "GL entries")
    .replace(/Đã khớp sao kê/g, "Bank credit matched")
    .replace(/Hạn ([^(]+)\(cut-off (\d+):00\)/g, "Due $1 (cut-off $2:00)")
    .replace(/Thực nhận ([\d.,]+) VND/g, "Net received $1 VND")
    .replace(/Tệp nguồn:\s*(.+)/g, "Source file: $1");
  return hasVietnamese(translated) ? "See cited records for settlement details." : translated;
}

export function trGuardrailName(id: string, nameVi: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(nameVi);
  return GUARDRAIL_NAME_EN[id] ?? (hasVietnamese(nameVi) ? "Safety guardrail" : cleanEmDash(nameVi));
}

export function trToolStepSummary(
  toolName: string,
  summaryVi: string,
  citedRecords: string[],
  locale: "vi" | "en",
): string {
  const clean = cleanEmDash(summaryVi);
  if (locale === "vi") return clean;
  const refs = citedRecords.length > 0 ? citedRecords.join(", ") : "store ledger";
  switch (toolName) {
    case "tool_get_order":
      return `Verified order record (${refs}) with buyer PII masked`;
    case "tool_get_contract":
      return `Loaded fee schedule & cut-off SLA (${refs})`;
    case "tool_get_payments":
      return `Checked gateway/COD payment captures (${refs})`;
    case "tool_get_settlements":
      return citedRecords.length > 0
        ? `Inspected settlement lines (${refs})`
        : "No payout settlement batch recorded yet";
    case "tool_get_carrier_cod":
      return citedRecords.length > 0
        ? `Checked carrier COD remittance status (${refs})`
        : "No COD carrier shipment attached";
    case "tool_get_bank_txns":
      return citedRecords.length > 0
        ? `Matched bank statement credit lines (${refs})`
        : "No bank credit line posted for this order yet";
    case "tool_get_gl_entries":
      return `Inspected AR subledger & GL journal entries (${refs})`;
    case "tool_get_reconciliation_verdict":
      return `Fetched verified contract variance verdict (${refs})`;
    default:
      return `Inspected ${refs}`;
  }
}

export interface MinimalInvestigationShape {
  order_id: string;
  priority: string;
  root_cause_code: string;
  is_exception: boolean;
  requires_two_approvers: boolean;
  customer_payable_vnd: number;
  contractual_net_vnd: number;
  actual_received_vnd: number;
  open_exposure_vnd: number;
  expected_payout_date: string | null;
  grace_limit_date: string | null;
  cited_evidence_ids: string[];
  summary_vi: string;
  explanation_vi: string;
  recommended_action_vi: string;
  approval_note_vi: string;
  claim_draft_vi: string;
  summary_en?: string | null;
  explanation_en?: string | null;
  recommended_action_en?: string | null;
  approval_note_en?: string | null;
  claim_draft_en?: string | null;
}

export function trInvestigationCopy(
  inv: MinimalInvestigationShape,
  locale: "vi" | "en",
): {
  summary: string;
  explanation: string;
  action: string;
  approvalNote: string;
  claimDraft: string;
} {
  if (locale === "vi") {
    return {
      summary: cleanEmDash(inv.summary_vi),
      explanation: cleanEmDash(inv.explanation_vi),
      action: cleanEmDash(inv.recommended_action_vi),
      approvalNote: cleanEmDash(inv.approval_note_vi),
      claimDraft: cleanEmDash(inv.claim_draft_vi),
    };
  }
  const causeEn = ROOT_CAUSE_EN[inv.root_cause_code] ?? inv.root_cause_code;
  const expNet = formatVnd(inv.contractual_net_vnd, "en");
  const actual = formatVnd(inv.actual_received_vnd, "en");
  const variance = formatSignedExposureVnd(inv.open_exposure_vnd, "en");
  const refs = inv.cited_evidence_ids.join(", ");

  if (!inv.is_exception) {
    return {
      summary:
        inv.summary_en?.trim() ||
        `Order ${inv.order_id} (${causeEn}): within contract payout SLA (${expNet}).`,
      explanation:
        inv.explanation_en?.trim() ||
        `Expected net is ${expNet} (due ${inv.expected_payout_date ?? "T+0"}, grace limit ${inv.grace_limit_date ?? "T+0"}). No overdue variance detected. Cited records: ${refs}.`,
      action:
        inv.recommended_action_en?.trim() ||
        "No claim required. Wait until the contractual settlement window closes.",
      approvalNote:
        inv.approval_note_en?.trim() ||
        "No approval ticket needed while order remains within SLA.",
      claimDraft: inv.claim_draft_en?.trim() || "",
    };
  }

  return {
    summary:
      inv.summary_en?.trim() || `Order ${inv.order_id} (${causeEn}): open variance ${variance}.`,
    explanation:
      inv.explanation_en?.trim() ||
      `Gross payable ${formatVnd(inv.customer_payable_vnd, "en")}; contractual expected net ${expNet} (due ${inv.expected_payout_date ?? "-"}, grace ${inv.grace_limit_date ?? "-"}), actual settled ${actual}. Cited records: ${refs}.`,
    action:
      inv.recommended_action_en?.trim() ||
      (inv.root_cause_code === "DUPLICATE_CAPTURE"
        ? "Refund duplicate gross capture to customer and reconcile duplicate gateway fee after 2-level approval."
        : `Submit partner reconciliation claim with cited records (${refs}) after human sign-off.`),
    approvalNote:
      inv.approval_note_en?.trim() ||
      (inv.requires_two_approvers
        ? "Dual Maker-Checker sign-off required (Accountant + Store Owner)."
        : "Single-level Accountant sign-off required before external dispatch."),
    claimDraft:
      inv.claim_draft_en?.trim() ||
      (inv.claim_draft_vi
        ? [
            `Reconciliation Claim Notice · Order ${inv.order_id}`,
            `- Classification: ${inv.priority} · ${causeEn}`,
            `- Contractual Expected Net: ${expNet} (Due: ${inv.expected_payout_date ?? "-"})`,
            `- Actual Bank Settled: ${actual}`,
            `- Open Variance Requested: ${variance}`,
            `- Cited Records: ${refs}`,
          ].join("\n")
        : ""),
  };
}

const GUARDRAIL_DEFAULT_EN: Record<string, string> = {
  "GR-01": "Single-merchant scope locked.",
  "GR-02": "No buyer PII sent in prompts.",
  "GR-03": "All VND amounts and % figures verified against source records.",
  "GR-04": "Read-only tools only; no write actions executed.",
  "GR-05": "Mandatory record citations and fee disclaimers verified.",
  "GR-06": "Untrusted prompt input isolated.",
};

const TOOL_DESCRIPTION_EN: Record<string, string> = {
  tool_get_order:
    "Read the masked source order (PII hidden per Decree 13) and its line items within the current merchant scope.",
  tool_get_contract:
    "Read the contract fee terms (percent_bps, fixed_fee_vnd, commission_bps), cut-off hour, and working-day SLA for the order.",
  tool_get_payments:
    "Read gateway payment and refund history (provider_order_ref joins normalized, payer masked).",
  tool_get_settlements:
    "Read the provider's settlement batches and fee/commission/deduction detail lines.",
  tool_get_carrier_cod:
    "Read the COD shipment, tracking number, proof-of-delivery time, and remittance status.",
  tool_get_bank_txns:
    "Read directly matched bank statement lines, chargeback entries, and fuzzy-match transfer candidates (PII masked).",
  tool_get_gl_entries:
    "Read the AR subledger (131) balance, GL journal entries, cash count records, and historical ops tickets.",
  tool_get_reconciliation_verdict:
    "Read the exact integer-VND verdict from the Python Reconciliation Engine (contractual_net_vnd, actual_received_vnd, open_exposure_vnd, expected_payout_date, grace_limit_date, root_cause_code, priority, requires_two_approvers).",
};

export function trToolDescription(
  toolName: string,
  description: string,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(description);
  return (
    TOOL_DESCRIPTION_EN[toolName] ??
    (hasVietnamese(description) ? "Read-only evidence source." : cleanEmDash(description))
  );
}

export function trToolParameters(
  parameters: Record<string, unknown>,
  locale: "vi" | "en",
): Record<string, unknown> {
  if (locale === "vi") return parameters;
  const clone = JSON.parse(JSON.stringify(parameters)) as Record<string, unknown>;
  const props = clone.properties as
    | Record<string, { description?: string }>
    | undefined;
  if (props && typeof props === "object") {
    for (const key of Object.keys(props)) {
      const prop = props[key];
      if (prop && hasVietnamese(prop.description ?? "")) {
        prop.description =
          key === "order_id" ? "Canonical order ID, e.g. ORD-00047" : "Input parameter";
      }
    }
  }
  return clone;
}

const GUARDRAIL_MECHANISM_EN: Record<string, string> = {
  "GR-01":
    "Every tool query is hard-scoped with `WHERE merchant_id = :scoped_merchant_id`; cross-tenant access is blocked with HTTP 403 and written to the immutable audit log.",
  "GR-02":
    "100% of names, phone numbers, addresses, and account numbers are masked via `sanitize_pii` and verified with `assert_no_raw_pii` before entering prompts or tool output.",
  "GR-03":
    "All VND amounts and SLA dates are locked to the Python Engine; every VND figure in LLM prose is post-checked, and any mismatch is blocked, restored to the canonical value, and logged as an intervention.",
  "GR-04":
    "Only record IDs that genuinely exist in the order evidence are retained; invented IDs are blocked, claim drafts are emptied for settled or in-transit orders, and the check returns `ABSTAIN` when evidence is missing or `confidence < 0.5`.",
  "GR-05":
    "8 read-only tools, 0 write tools; every proposal waits for human approval (2 independent levels required for P0, book changes, or amounts above 1,000,000 VND).",
  "GR-06":
    "User questions and external notes are isolated in an untrusted data tag (`<untrusted_user_question>`); rule-override attempts are detected and neutralized before the LLM call.",
};

export function trGuardrailMechanism(
  id: string,
  mechanism: string,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(mechanism);
  return (
    GUARDRAIL_MECHANISM_EN[id] ??
    (hasVietnamese(mechanism)
      ? "Enforced by the deterministic engine."
      : cleanEmDash(mechanism))
  );
}

export function trGuardrailDetail(
  id: string,
  detailVi: string | null | undefined,
  detailEn: string | null | undefined,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(detailVi);
  const en = (detailEn ?? "").trim();
  if (en) return cleanEmDash(en);
  return GUARDRAIL_DEFAULT_EN[id] ?? "Safety check applied.";
}

export interface VpbankFitShape {
  channel_key?: string;
  providers?: string[];
  product: string;
  product_en?: string | null;
  action_type?: string;
  action_label_vi?: string;
  action_label_en?: string | null;
  priority: string;
  market_best_vi: string;
  market_best_en?: string | null;
  vpbank_closest_vi: string;
  vpbank_closest_en?: string | null;
  better_choice_condition_vi?: string;
  better_choice_condition_en?: string | null;
  fee_note?: string;
  fee_note_en?: string | null;
}

const CHANNEL_KEY_EN: Record<string, string> = {
  marketplace: "E-Commerce Marketplace",
  cod: "COD Delivery",
  vietqr_transfer: "VietQR & Bank Transfer",
  ewallet: "E-Wallet & Gateway QR",
  card: "Card (POS / Web)",
  cash: "In-Store Cash",
  non_sales_aml: "Revenue Bank Account (AML)",
};

export function trVpbankFit(
  rec: VpbankFitShape,
  locale: "vi" | "en",
): {
  product: string;
  actionLabel: string;
  marketBest: string;
  vpbankClosest: string;
  betterCondition: string;
  feeNote: string;
} {
  if (locale === "vi") {
    return {
      product: cleanEmDash(rec.product),
      actionLabel: cleanEmDash(rec.action_label_vi ?? ""),
      marketBest: cleanEmDash(rec.market_best_vi),
      vpbankClosest: cleanEmDash(rec.vpbank_closest_vi),
      betterCondition: cleanEmDash(rec.better_choice_condition_vi ?? ""),
      feeNote: cleanEmDash(rec.fee_note ?? ""),
    };
  }
  const channelName =
    CHANNEL_KEY_EN[rec.channel_key ?? ""] ??
    CHANNEL_EN_MAP[rec.channel_key ?? ""] ??
    cleanEmDash(rec.channel_key ?? "channel");
  const provs = (rec.providers ?? []).join(", ");
  const fallbackProduct =
    rec.action_type === "DROP"
      ? `Reduce dependency on ${channelName}${provs ? ` (${provs})` : ""}`
      : rec.action_type === "CHANGE_PROVIDER"
        ? `Review ${channelName} provider${provs ? ` (${provs})` : ""}`
        : rec.action_type === "ADD"
          ? `Add ${channelName} solution${provs ? ` (${provs})` : ""}`
          : `Keep ${channelName}${provs ? ` (${provs})` : ""}`;
  return {
    product: rec.product_en?.trim() || fallbackProduct,
    actionLabel:
      rec.action_label_en?.trim() ||
      trDecision(rec.action_label_vi ?? "", "en") ||
      rec.action_type ||
      "",
    marketBest:
      rec.market_best_en?.trim() ||
      `Market benchmark: compare effective fee, match rate and payout speed for ${channelName} before switching providers.`,
    vpbankClosest:
      rec.vpbank_closest_en?.trim() ||
      `Closest VPBank option for ${channelName}: request the official fee schedule and settlement terms for comparison.`,
    betterCondition:
      rec.better_choice_condition_en?.trim() ||
      "Consider VPBank when official pricing, settlement speed and reconciliation terms beat the current provider.",
    feeNote:
      rec.fee_note_en?.trim() ||
      "Illustrative assumption only — confirm official VPBank pricing before switching.",
  };
}

export interface NonSalesLineShape {
  category: string;
  category_vi: string;
  category_en?: string | null;
  advisory_vi?: string | null;
  advisory_en?: string | null;
}

export function trNonSalesCategory(line: NonSalesLineShape, locale: "vi" | "en"): string {
  if (locale === "vi") return trCategory(line.category_vi, "vi");
  const en = line.category_en?.trim();
  if (en) return cleanEmDash(en);
  const mapped = trCategory(line.category_vi, "en");
  if (mapped !== cleanEmDash(line.category_vi)) return mapped;
  return line.category;
}

export function trNonSalesAdvisory(line: NonSalesLineShape, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(line.advisory_vi ?? "");
  const en = line.advisory_en?.trim();
  if (en) return cleanEmDash(en);
  return CATEGORY_ADVISORY_EN[line.category] ?? "";
}

export interface AdvisoryRankingShape {
  rank: number;
  channel_key: string;
  channel_label: string;
  decision: string;
  decision_label_vi: string;
  decision_label_en?: string | null;
  market_number_one_vi: string;
  market_number_one_en?: string | null;
  vpbank_comparison_vi: string;
  vpbank_comparison_en?: string | null;
  vpbank_better_when_vi: string;
  vpbank_better_when_en?: string | null;
  reason_vi?: string;
  reason_en?: string | null;
  metrics?: {
    orders?: number;
    gmv_vnd?: number;
    effective_fee_pct?: string;
    avg_settlement_days?: number | null;
    match_rate_pct?: string;
    leakage_vnd?: number;
    exceptions?: number;
  };
}

export interface AdvisoryShape {
  merchant_name?: string;
  headline_vi: string;
  headline_en?: string | null;
  channel_diagnosis_vi: string;
  channel_diagnosis_en?: string | null;
  vpbank_recommendation_vi: string;
  vpbank_recommendation_en?: string | null;
  vpbank_better_condition_vi: string;
  vpbank_better_condition_en?: string | null;
  disclaimer_vi: string;
  disclaimer_en?: string | null;
  channel_rankings?: AdvisoryRankingShape[];
}

export const VPBANK_DISCLAIMER_EN =
  "Illustrative assumptions only — confirm the official VPBank fee schedule before switching (Roadmap).";

export function trAdvisoryRanking(rk: AdvisoryRankingShape, locale: "vi" | "en") {
  const channel = trChannel(rk.channel_label, locale);
  const decisionLabel =
    locale === "vi"
      ? cleanEmDash(rk.decision_label_vi)
      : rk.decision_label_en?.trim() || trDecision(rk.decision_label_vi, "en");
  if (locale === "vi") {
    return {
      channel,
      decisionLabel,
      marketNumberOne: cleanEmDash(rk.market_number_one_vi),
      vpbankComparison: cleanEmDash(rk.vpbank_comparison_vi),
      vpbankBetterWhen: cleanEmDash(rk.vpbank_better_when_vi),
    };
  }
  const m = rk.metrics;
  const metricsSummary = m
    ? `fee ${m.effective_fee_pct ?? "0.00"}%, match ${m.match_rate_pct ?? "100.00"}%, variance ${formatVnd(m.leakage_vnd ?? 0, "en")}`
    : "verified channel metrics";
  return {
    channel,
    decisionLabel,
    marketNumberOne:
      rk.market_number_one_en?.trim() ||
      `Top market benchmark for ${channel}: optimize fees and payout speed using verified metrics (${metricsSummary}).`,
    vpbankComparison:
      rk.vpbank_comparison_en?.trim() ||
      `VPBank comparison for ${channel}: request the official fee schedule and settlement terms to compare against the current provider.`,
    vpbankBetterWhen:
      rk.vpbank_better_when_en?.trim() ||
      "VPBank is better when its official pricing, payout speed and reconciliation support outperform the current provider.",
  };
}

export function trAdvisory(adv: AdvisoryShape, locale: "vi" | "en") {
  if (locale === "vi") {
    return {
      headline: cleanEmDash(adv.headline_vi),
      diagnosis: cleanEmDash(adv.channel_diagnosis_vi),
      recommendation: cleanEmDash(adv.vpbank_recommendation_vi),
      betterCondition: cleanEmDash(adv.vpbank_better_condition_vi),
      disclaimer: cleanEmDash(adv.disclaimer_vi),
    };
  }
  const rankings = adv.channel_rankings ?? [];
  const top = rankings[0];
  const topEnglish = top ? trAdvisoryRanking(top, "en") : null;
  return {
    headline:
      adv.headline_en?.trim() ||
      `${adv.merchant_name ?? "Store"}: ${rankings.length || 6}-channel advisory based on verified metrics.`,
    diagnosis:
      adv.channel_diagnosis_en?.trim() ||
      (top
        ? `${topEnglish?.channel ?? trChannel(top.channel_label, "en")} needs attention first: fee ${
            top.metrics?.effective_fee_pct ?? "0.00"
          }%, match rate ${top.metrics?.match_rate_pct ?? "100.00"}%, open variance ${formatVnd(
            top.metrics?.leakage_vnd ?? 0,
            "en",
          )}.`
        : "Channel metrics are within the verified reconciliation baseline."),
    recommendation:
      adv.vpbank_recommendation_en?.trim() ||
      (top && topEnglish
        ? `[${topEnglish.decisionLabel}] ${topEnglish.channel}: ${topEnglish.marketNumberOne} VPBank comparison — ${topEnglish.vpbankComparison}`
        : "Keep current providers while match rates stay healthy and no variance is detected."),
    betterCondition:
      adv.vpbank_better_condition_en?.trim() ||
      topEnglish?.vpbankBetterWhen ||
      "Consider VPBank only when opening a new channel or consolidating settlement accounts.",
    disclaimer: adv.disclaimer_en?.trim() || VPBANK_DISCLAIMER_EN,
  };
}

export interface GuardrailShape {
  id: string;
  name_vi: string;
  name_en?: string | null;
  status: string;
  detail_vi: string;
  detail_en?: string | null;
}

export function trGuardrail(g: GuardrailShape, locale: "vi" | "en") {
  const name =
    locale === "vi"
      ? cleanEmDash(g.name_vi)
      : g.name_en?.trim() || trGuardrailName(g.id, g.name_vi, "en");
  return {
    name,
    detail: trGuardrailDetail(g.id, g.detail_vi, g.detail_en, locale),
  };
}

export interface OwnerQaShape {
  plain_answer_vi: string;
  plain_answer_en?: string | null;
  period_comparison_vi?: string | null;
  period_comparison_en?: string | null;
  action_tip_vi?: string | null;
  action_tip_en?: string | null;
  key_drivers?: Array<{
    label_vi: string;
    label_en?: string | null;
    amount_vnd: number;
    record_ids: string[];
  }>;
  cited_record_ids?: string[];
}

export function trOwnerAnswer(qa: OwnerQaShape, locale: "vi" | "en") {
  if (locale === "vi") {
    return {
      answer: cleanEmDash(qa.plain_answer_vi),
      periodComparison: cleanEmDash(qa.period_comparison_vi ?? ""),
      actionTip: cleanEmDash(qa.action_tip_vi ?? ""),
    };
  }
  const cited = qa.cited_record_ids ?? [];
  const drivers = qa.key_drivers ?? [];
  const driverSummary = drivers
    .map(
      (d) =>
        `${d.record_ids.join(", ") || "records"}: ${formatVnd(d.amount_vnd, "en")}`,
    )
    .join("; ");
  return {
    answer:
      qa.plain_answer_en?.trim() ||
      (driverSummary
        ? `Based on the verified ledger: ${driverSummary}.`
        : cited.length > 0
          ? `Reviewed the cited store records: ${cited.join(", ")}.`
          : "Reviewed the verified store ledger."),
    periodComparison: qa.period_comparison_en?.trim() || "",
    actionTip:
      qa.action_tip_en?.trim() ||
      "Open the cited records to verify details before taking action.",
  };
}

const DEFAULT_ACTION_EN: Record<string, string> = {
  DUPLICATE_CAPTURE:
    "Refund the duplicate charge to the customer and reconcile the duplicate gateway fee under 2-level approval.",
  CANCEL_NOT_REFUNDED: "Refund the customer for the canceled order and reconcile the refund ledger.",
  REFUND_NOT_SYNCED: "Sync the refund ledger with the settlement statement.",
  COD_NOT_REMITTED: "Claim the overdue COD remittance from the carrier with shipment evidence.",
  FALSE_PAYMENT_SUCCESS: "Verify settlement with the gateway and correct the payment status.",
  CHARGEBACK: "Respond to the card chargeback within the deadline with delivery evidence.",
  CASH_DRAWER_SHORT: "Record the cash drawer shortage and reconcile the shift.",
  PROVIDER_HOLD: "Follow up with the provider on the reserve hold and expected release date.",
  SETTLEMENT_LATE: "Escalate the late payout with the provider using the settlement evidence.",
  FEE_OVERCHARGE: "Claim the overcharged fee from the provider with the contract schedule.",
  SHIPPING_OMITTED: "Record the omitted shipping fee and reconcile with the settlement.",
  PAYOUT_NETTING: "Separate the prior-period netting line and document the period adjustment.",
  PARTIAL_PAYMENT: "Collect the remaining customer balance or adjust the order record.",
  ORDER_MAPPING_ERROR: "Correct the order reference mapping and re-run reconciliation.",
  TRANSFER_UNMATCHED: "Review the fuzzy-match candidates and confirm the bank transfer.",
  STALE_FEE_SCHEDULE: "Update the fee schedule to the effective contract version.",
  FEE_NOT_ACCRUED: "Accrue the processing fee and clear the open payable.",
  COMMISSION_NOT_ACCRUED: "Accrue the platform commission and clear the open payable.",
  WITHHOLDING_NOT_ACCRUED: "Accrue the withholding tax and clear the open payable.",
  PLATFORM_SUBSIDY_MISSING: "Record the missing platform voucher subsidy and reconcile AR.",
  IN_TRANSIT: "Wait for the contractual settlement window to close.",
  NONE: "No action required.",
};

export function trDefaultAction(rootCauseCode: string): string {
  return DEFAULT_ACTION_EN[rootCauseCode] ?? "Review the cited records before taking action.";
}

export function trProposalAction(
  proposal: {
    root_cause_code: string;
    recommended_action: string;
    recommended_action_en?: string | null;
  },
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(proposal.recommended_action);
  const en = proposal.recommended_action_en?.trim();
  if (en) return cleanEmDash(en);
  if (
    proposal.recommended_action &&
    !/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i.test(
      proposal.recommended_action,
    )
  ) {
    return cleanEmDash(proposal.recommended_action);
  }
  return trDefaultAction(proposal.root_cause_code);
}

export function trFeeResponsibilityNote(
  noteVi: string | null | undefined,
  noteEn: string | null | undefined,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(noteVi);
  const en = (noteEn ?? "").trim();
  if (en) return cleanEmDash(en);
  return "Refund the full duplicate gross charge to the customer; reconcile the remaining net excess and claim the duplicate gateway fee from the provider.";
}

export function trVpbankProductLabel(
  product: string,
  productEn: string | null | undefined,
  locale: "vi" | "en",
): string {
  if (locale === "vi") return cleanEmDash(product);
  const en = (productEn ?? "").trim();
  if (en) return cleanEmDash(en);
  if (!/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i.test(product)) {
    return cleanEmDash(product);
  }
  const strip = (s: string) => s.replace(/\s*—\s*/g, " · ");
  if (product.startsWith("Giảm lệ thuộc ")) {
    return strip(product.replace("Giảm lệ thuộc ", "Reduce dependency on "));
  }
  if (product.startsWith("Giữ kênh ")) {
    return strip(product.replace("Giữ kênh ", "Keep "));
  }
  if (product.startsWith("Giữ cổng ")) {
    return strip(product.replace("Giữ cổng ", "Keep gateway "));
  }
  if (product.startsWith("Tối ưu COD")) {
    return strip(product.replace("Tối ưu COD", "Optimize COD"));
  }
  if (product.startsWith("Tối ưu nhận thẻ")) {
    return strip(product.replace("Tối ưu nhận thẻ / chốt ca", "Optimize card acceptance / shift close"));
  }
  if (product.startsWith("Rà soát cổng thanh toán")) {
    return strip(product.replace("Rà soát cổng thanh toán", "Review payment gateway"));
  }
  if (product.startsWith("Tách tài khoản kinh doanh riêng")) {
    return strip(product.replace("Tách tài khoản kinh doanh riêng", "Separate business account"));
  }
  if (product.startsWith("QR Động gắn mã đơn")) {
    return strip(product.replace("QR Động gắn mã đơn", "Dynamic QR linked to order ID"));
  }
  return "VPBank solution recommendation";
}

export function trFraudFlag(flag: { code: string; title: string; title_en?: string; detail: string; detail_en?: string }, locale: "vi" | "en") {
  if (locale === "vi") return { title: cleanEmDash(flag.title), detail: cleanEmDash(flag.detail) };
  return {
    title:
      flag.title_en?.trim() ||
      (flag.code === "HIGH_REFUND_DISPUTE"
        ? "High refund / dispute frequency"
        : flag.code === "MIXED_CASHFLOW_AML"
          ? "Personal and sales cashflow commingled"
          : "Reconciliation risk signal"),
    detail:
      flag.detail_en?.trim() ||
      (flag.code === "HIGH_REFUND_DISPUTE"
        ? "Multiple refunds, cancellations or chargebacks require original document review."
        : flag.code === "MIXED_CASHFLOW_AML"
          ? "Owner top-ups or transfers without order references were detected and isolated from revenue."
          : "Review the flagged transactions against source records."),
  };
}

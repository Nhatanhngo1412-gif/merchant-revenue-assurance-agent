import { formatSignedExposureVnd, formatVnd } from "../format/vnd";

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
  "Quẹt thẻ POS / Web": "Card (POS & Web)",
  "VietQR & Chuyển khoản": "VietQR & Bank Transfer",
  "Chuyển khoản VietQR": "VietQR & Bank Transfer",
  "Sàn TMĐT": "E-Commerce Marketplace",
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
  "Đối soát cổng TT": "Payment Gateway Ops",
  "Đối soát cổng thanh toán": "Payment Gateway Ops",
  "Quản lý sàn": "Marketplace Operations",
  "Vận hành sàn TMĐT": "Marketplace Operations",
  "Chủ cửa hàng": "Store Owner",
  "Thu ngân & Kế toán": "Cashier & Accountant",
};

const CATEGORY_EN_MAP: Record<string, string> = {
  "Lãi tiền gửi ngân hàng": "Bank Deposit Interest",
  "Phí duy trì tài khoản": "Account Maintenance Fee",
  "Chủ quán nạp vốn / tiền cá nhân": "Owner Capital / Personal Transfer",
  "Nạp vốn / tiền cá nhân trộn lẫn": "Owner Capital / Commingled Funds",
  "Hoàn thuế / Khác": "Tax Refund / Other",
};

const DECISION_EN_MAP: Record<string, string> = {
  "Giữ kênh hiện tại": "Keep current",
  "Đổi nhà cung cấp": "Switch provider",
  "Giảm tỷ trọng / Dừng": "Reduce or drop",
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

export function trChannel(label: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(label);
  return CHANNEL_EN_MAP[label] ?? cleanEmDash(label);
}

export function trPriorityWord(word: string, locale: "vi" | "en"): string {
  if (locale === "vi") return word;
  return PRIORITY_WORD_EN[word] ?? word;
}

export function trOwner(owner: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(owner);
  return OWNER_EN_MAP[owner] ?? cleanEmDash(owner);
}

export function trCategory(cat: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(cat);
  return CATEGORY_EN_MAP[cat] ?? cleanEmDash(cat);
}

export function trDecision(label: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(label);
  return DECISION_EN_MAP[label] ?? cleanEmDash(label);
}

export function trTimelineTitle(title: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(title);
  return TIMELINE_TITLE_EN[title] ?? cleanEmDash(title);
}

export function trTimelineDetail(detail: string, locale: "vi" | "en"): string {
  const cleaned = cleanEmDash(detail);
  if (locale === "vi") return cleaned;
  return cleaned
    .replace(/\((\d+) giao dịch\)/g, "($1 txn)")
    .replace(/Chưa có lệnh quyết toán quá hạn/g, "No settlement batch remitted (overdue)")
    .replace(/Chưa có lệnh quyết toán/g, "Awaiting settlement batch")
    .replace(/Chưa có báo có sao kê/g, "No bank credit posted yet")
    .replace(/Công nợ AR mở/g, "Open AR balance")
    .replace(/bút toán GL/g, "GL entries")
    .replace(/Đã khớp sao kê/g, "Bank credit matched");
}

export function trGuardrailName(id: string, nameVi: string, locale: "vi" | "en"): string {
  if (locale === "vi") return cleanEmDash(nameVi);
  return GUARDRAIL_NAME_EN[id] ?? cleanEmDash(nameVi);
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
      summary: `Order ${inv.order_id} (${causeEn}): within contract payout SLA (${expNet}).`,
      explanation: `Expected net is ${expNet} (due ${inv.expected_payout_date ?? "T+0"}, grace limit ${inv.grace_limit_date ?? "T+0"}). No overdue variance detected. Cited records: ${refs}.`,
      action: "No claim required. Wait until the contractual settlement window closes.",
      approvalNote: "No approval ticket needed while order remains within SLA.",
      claimDraft: "",
    };
  }

  return {
    summary: `Order ${inv.order_id} (${causeEn}): open variance ${variance}.`,
    explanation: `Gross payable ${formatVnd(inv.customer_payable_vnd, "en")}; contractual expected net ${expNet} (due ${inv.expected_payout_date ?? "-"}, grace ${inv.grace_limit_date ?? "-"}), actual settled ${actual}. Cited records: ${refs}.`,
    action:
      inv.root_cause_code === "DUPLICATE_CAPTURE"
        ? "Refund duplicate gross capture to customer and reconcile duplicate gateway fee after 2-level approval."
        : `Submit partner reconciliation claim with cited records (${refs}) after human sign-off.`,
    approvalNote: inv.requires_two_approvers
      ? "Dual Maker-Checker sign-off required (Accountant + Store Owner)."
      : "Single-level Accountant sign-off required before external dispatch.",
    claimDraft: inv.claim_draft_vi
      ? [
          `Reconciliation Claim Notice · Order ${inv.order_id}`,
          `- Classification: ${inv.priority} · ${causeEn}`,
          `- Contractual Expected Net: ${expNet} (Due: ${inv.expected_payout_date ?? "-"})`,
          `- Actual Bank Settled: ${actual}`,
          `- Open Variance Requested: ${variance}`,
          `- Cited Records: ${refs}`,
        ].join("\n")
      : "",
  };
}

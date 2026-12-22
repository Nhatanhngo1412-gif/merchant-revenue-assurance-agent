import {
  AlertOctagon,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useI18n } from "../../providers/I18nProvider";

const PRIORITY_LABEL: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    P0: "Khẩn cấp",
    P1: "Ưu tiên cao",
    P2: "Cần xử lý",
    P3: "Kiểm tra sổ",
    P4: "Ổn định",
  },
  en: {
    P0: "Critical",
    P1: "High",
    P2: "Action needed",
    P3: "Ledger check",
    P4: "Healthy",
  },
};

const SHORT_ROOT_CAUSE: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    DUPLICATE_CAPTURE: "Thu trùng tiền khách",
    CANCEL_NOT_REFUNDED: "Hủy đơn chưa hoàn",
    REFUND_NOT_SYNCED: "Lệch hoàn tiền",
    COD_NOT_REMITTED: "Trễ tiền thu hộ",
    FALSE_PAYMENT_SUCCESS: "Báo đã trả nhưng chưa về",
    CHARGEBACK: "Khách khiếu nại thẻ",
    CASH_DRAWER_SHORT: "Thiếu tiền tại quầy",
    PROVIDER_HOLD: "Đối tác tạm giữ tiền",
    SETTLEMENT_LATE: "Chậm chuyển tiền",
    FEE_OVERCHARGE: "Bị trừ vượt phí",
    SHIPPING_OMITTED: "Thiếu phí giao hàng",
    PAYOUT_NETTING: "Bị cấn trừ khoản cũ",
    PARTIAL_PAYMENT: "Khách chuyển thiếu",
    ORDER_MAPPING_ERROR: "Gắn nhầm mã đơn",
    TRANSFER_UNMATCHED: "Chuyển khoản chờ khớp",
    STALE_FEE_SCHEDULE: "Áp biểu phí cũ",
    FEE_NOT_ACCRUED: "Chưa ghi nhận phí",
    COMMISSION_NOT_ACCRUED: "Chưa ghi hoa hồng",
    WITHHOLDING_NOT_ACCRUED: "Chưa ghi khoản thuế",
    PLATFORM_SUBSIDY_MISSING: "Thiếu tiền trợ giá",
    IN_TRANSIT: "Đang chờ tiền về",
    NONE: "Đã khớp",
  },
  en: {
    DUPLICATE_CAPTURE: "Duplicate charge",
    CANCEL_NOT_REFUNDED: "Canceled unrefunded",
    REFUND_NOT_SYNCED: "Unsynced refund",
    COD_NOT_REMITTED: "Overdue COD",
    FALSE_PAYMENT_SUCCESS: "Unsettled success",
    CHARGEBACK: "Card chargeback",
    CASH_DRAWER_SHORT: "Cash drawer short",
    PROVIDER_HOLD: "Provider reserve hold",
    SETTLEMENT_LATE: "Late payout",
    FEE_OVERCHARGE: "Fee overcharge",
    SHIPPING_OMITTED: "Missing shipping fee",
    PAYOUT_NETTING: "Prior period netting",
    PARTIAL_PAYMENT: "Customer underpaid",
    ORDER_MAPPING_ERROR: "Order mapping mismatch",
    TRANSFER_UNMATCHED: "Unmatched transfer",
    STALE_FEE_SCHEDULE: "Stale fee schedule",
    FEE_NOT_ACCRUED: "Unaccrued fee",
    COMMISSION_NOT_ACCRUED: "Unaccrued commission",
    WITHHOLDING_NOT_ACCRUED: "Unaccrued tax",
    PLATFORM_SUBSIDY_MISSING: "Missing platform subsidy",
    IN_TRANSIT: "Within payout SLA",
    NONE: "Matched",
  },
};

interface PriorityBadgeProps {
  priority: string;
  rootCauseCode?: string;
  label?: string;
}

export function PriorityBadge({ priority, rootCauseCode, label }: PriorityBadgeProps) {
  const { locale } = useI18n();
  const code = ["P0", "P1", "P2", "P3", "P4"].includes(priority) ? priority : "P4";
  const Icon =
    code === "P0"
      ? AlertOctagon
      : code === "P1"
        ? AlertTriangle
        : code === "P2"
          ? Clock
          : code === "P3"
            ? BookOpenCheck
            : CheckCircle2;

  const priorityText = PRIORITY_LABEL[locale][code] ?? PRIORITY_LABEL[locale].P4;
  const mappedCause = rootCauseCode ? SHORT_ROOT_CAUSE[locale][rootCauseCode] : undefined;
  const displayLabel = mappedCause || label;

  return (
    <span className={`prio-badge prio-${code}`} title={displayLabel ?? priorityText}>
      <Icon size={13} strokeWidth={1.9} style={{ flexShrink: 0 }} aria-hidden="true" />
      <span>{priorityText}</span>
      {displayLabel ? <span>· {displayLabel}</span> : null}
    </span>
  );
}

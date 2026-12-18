import {
  AlertOctagon,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
} from "lucide-react";

const SHORT_ROOT_CAUSE_VI: Record<string, string> = {
  DUPLICATE_CAPTURE: "Thu trùng 2 lần",
  CANCEL_NOT_REFUNDED: "Hủy chưa hoàn",
  REFUND_NOT_SYNCED: "Lệch hoàn tiền",
  COD_NOT_REMITTED: "Quá hạn COD",
  FALSE_PAYMENT_SUCCESS: "Báo có ảo",
  CHARGEBACK: "Chargeback",
  CASH_DRAWER_SHORT: "Thiếu quỹ quầy",
  PROVIDER_HOLD: "Cổng tạm giữ",
  SETTLEMENT_LATE: "Chậm payout",
  FEE_OVERCHARGE: "Thu vượt phí",
  SHIPPING_OMITTED: "Thiếu phí ship",
  PAYOUT_NETTING: "Cấn trừ nợ cũ",
  PARTIAL_PAYMENT: "Khách trả thiếu",
  ORDER_MAPPING_ERROR: "Gắn nhầm đơn",
  TRANSFER_UNMATCHED: "CK chờ khớp",
  STALE_FEE_SCHEDULE: "Biểu phí cũ",
  FEE_NOT_ACCRUED: "Chưa ghi phí",
  COMMISSION_NOT_ACCRUED: "Chưa ghi hoa hồng",
  WITHHOLDING_NOT_ACCRUED: "Chưa ghi thuế",
  PLATFORM_SUBSIDY_MISSING: "Thiếu trợ giá",
  IN_TRANSIT: "Chờ trong hạn",
  NONE: "Đã khớp",
};

interface PriorityBadgeProps {
  priority: string;
  rootCauseCode?: string;
  label?: string;
}

export function PriorityBadge({ priority, rootCauseCode, label }: PriorityBadgeProps) {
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

  const displayLabel = (rootCauseCode && SHORT_ROOT_CAUSE_VI[rootCauseCode]) || label;

  return (
    <span className={`prio-badge prio-${code}`} title={label ?? displayLabel}>
      <Icon size={13} strokeWidth={1.9} style={{ flexShrink: 0 }} aria-hidden="true" />
      <span translate="no">{code}</span>
      {displayLabel ? <span>· {displayLabel}</span> : null}
    </span>
  );
}

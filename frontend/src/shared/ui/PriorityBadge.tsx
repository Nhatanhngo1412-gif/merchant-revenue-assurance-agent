import {
  AlertOctagon,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
} from "lucide-react";

const PRIORITY_LABEL_VI: Record<string, string> = {
  P0: "Khẩn cấp",
  P1: "Ưu tiên cao",
  P2: "Cần xử lý",
  P3: "Kiểm tra sổ",
  P4: "Ổn định",
};

const SHORT_ROOT_CAUSE_VI: Record<string, string> = {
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

  const priorityText = PRIORITY_LABEL_VI[code] ?? "Ổn định";
  const displayLabel = (rootCauseCode && SHORT_ROOT_CAUSE_VI[rootCauseCode]) || label;

  return (
    <span className={`prio-badge prio-${code}`} title={label ?? displayLabel ?? priorityText}>
      <Icon size={13} strokeWidth={1.9} style={{ flexShrink: 0 }} aria-hidden="true" />
      <span>{priorityText}</span>
      {displayLabel ? <span>· {displayLabel}</span> : null}
    </span>
  );
}

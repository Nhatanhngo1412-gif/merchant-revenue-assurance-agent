import { Check, CheckCheck, FileCheck2, XCircle } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { ApprovalRecord } from "../types";

interface ApprovalRowActionsProps {
  item: ApprovalRecord;
  isBusy: boolean;
  onApprove: (approvalId: string) => void;
  onReject: (approvalId: string, reason: string) => void;
  onCloseCase: (approvalId: string, proofRef: string) => void;
}

export function ApprovalRowActions({
  item,
  isBusy,
  onApprove,
  onReject,
  onCloseCase,
}: ApprovalRowActionsProps) {
  const { locale } = useI18n();
  const vi = locale === "vi";
  const [proofRef, setProofRef] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);

  if (item.status === "CLOSED") {
    return (
      <span className="prio-badge prio-P4">
        <FileCheck2 size={13} aria-hidden="true" />
        {vi ? "Đã đóng" : "Closed"} ·{" "}
        <code translate="no" style={{ fontSize: 11.5 }}>
          {item.closure_proof_ref}
        </code>
      </span>
    );
  }

  if (item.status === "REJECTED") {
    return (
      <span className="prio-badge prio-P0">
        {vi ? "Đã từ chối:" : "Rejected:"} {item.reject_reason ?? "-"}
      </span>
    );
  }

  if (item.status === "APPROVED") {
    return (
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <input
          type="text"
          id={`proof-ref-${item.approval_id}`}
          className="input"
          style={{ width: 170, height: 30 }}
          spellCheck={false}
          value={proofRef}
          onChange={(e) => setProofRef(e.target.value)}
          placeholder={vi ? "Mã chứng từ (BNK-REF)…" : "Proof ref (BNK-REF)…"}
          aria-label={vi ? "Mã chứng từ đóng hồ sơ" : "Closure proof reference"}
        />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={isBusy}
          onClick={() => onCloseCase(item.approval_id, proofRef)}
        >
          {vi ? "Đóng hồ sơ" : "Close Case"}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-primary btn-sm btn-has-icon"
          disabled={isBusy}
          onClick={() => onApprove(item.approval_id)}
        >
          {item.status === "PENDING" ? (
            <>
              <Check size={13} aria-hidden="true" />
              {vi ? "Kế toán duyệt (Bước 1)" : "Approve Step 1 (Accountant)"}
            </>
          ) : (
            <>
              <CheckCheck size={13} aria-hidden="true" />
              {vi ? "Chủ quán duyệt (Bước 2)" : "Approve Step 2 (Owner)"}
            </>
          )}
        </button>

        <button
          type="button"
          className="btn btn-danger btn-sm btn-has-icon"
          disabled={isBusy}
          onClick={() => setShowRejectBox((v) => !v)}
        >
          <XCircle size={13} aria-hidden="true" />
          {vi ? "Từ chối" : "Reject"}
        </button>
      </div>

      {showRejectBox ? (
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="input"
            style={{ width: 180, height: 30 }}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder={vi ? "Nhập lý do từ chối…" : "Rejection reason…"}
            aria-label={vi ? "Nhập lý do từ chối" : "Rejection reason"}
          />
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={isBusy}
            onClick={() => onReject(item.approval_id, rejectNote)}
          >
            {vi ? "Xác nhận" : "Confirm"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

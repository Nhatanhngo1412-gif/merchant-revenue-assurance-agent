import { Check, CheckCheck, FileCheck2, RotateCcw, XCircle } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../../../providers/SessionProvider";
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
  const { session } = useSession();
  const vi = locale === "vi";
  const isAccountant = session.role === "merchant_accountant";
  const isOwner = session.role === "merchant_owner";
  const needsSecondApprover = item.required_approvers >= 2;
  const firstSigner = (item.approver_1 ?? "").trim();
  // A Step-1 signature from the Store Owner (Checker) deadlocks Step 2 under BR-03.
  const firstSignerIsOwner =
    firstSigner.length > 0 &&
    (firstSigner.toLowerCase() === ROLE_ACTORS.merchant_owner.actor.trim().toLowerCase() ||
      /\(Chủ (cửa hàng|quán)\)/i.test(firstSigner));
  const awaitingOwner = item.status === "AWAITING_SECOND_APPROVER";
  const needsStep1Resign = awaitingOwner && firstSignerIsOwner;
  const accountantCanResign = needsStep1Resign && isAccountant;

  const canSign =
    item.status === "PENDING"
      ? isAccountant || !needsSecondApprover
      : awaitingOwner
        ? accountantCanResign || (isOwner && !needsStep1Resign)
        : false;
  const stepBlocked = !canSign;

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

  const blockedTitle = stepBlocked
    ? item.status === "PENDING"
      ? vi
        ? "Chuyển sang Kế toán cửa hàng để ký Bước 1"
        : "Switch to Store Accountant to sign Step 1"
      : needsStep1Resign
        ? vi
          ? "Bước 1 đang do Chủ quán ký — cần Kế toán ký lại Bước 1 trước"
          : "Step 1 was signed by the Store Owner — the Store Accountant must re-sign Step 1 first"
        : vi
          ? "Chuyển sang Chủ quán để ký Bước 2"
          : "Switch to Store Owner to sign Step 2"
    : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-primary btn-sm btn-has-icon"
          disabled={isBusy || stepBlocked}
          title={blockedTitle}
          onClick={() => onApprove(item.approval_id)}
        >
          {accountantCanResign ? (
            <>
              <RotateCcw size={13} aria-hidden="true" />
              {vi ? "Ký lại Bước 1 (Kế toán)" : "Re-sign Step 1 (Accountant)"}
            </>
          ) : item.status === "PENDING" ? (
            <>
              <Check size={13} aria-hidden="true" />
              {needsSecondApprover
                ? vi
                  ? "Kế toán duyệt (Bước 1)"
                  : "Approve Step 1 (Accountant)"
                : vi
                  ? "Duyệt (1 cấp)"
                  : "Approve (single signer)"}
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

      {accountantCanResign ? (
        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
          {vi
            ? "Bước 1 trước đó do Chủ quán ký. Kế toán ký lại Bước 1 để Chủ quán có thể duyệt Bước 2 độc lập."
            : "Step 1 was previously signed by the Store Owner. Re-sign Step 1 as Accountant so the Owner can independently verify Step 2."}
        </span>
      ) : stepBlocked ? (
        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
          {item.status === "PENDING"
            ? vi
              ? "Bước 1 cần Kế toán cửa hàng ký (Maker)."
              : "Step 1 requires the Store Accountant (Maker)."
            : needsStep1Resign
              ? vi
                ? "Bước 1 đang do Chủ quán ký — cần Kế toán ký lại Bước 1 trước khi duyệt Bước 2."
                : "Step 1 was signed by the Store Owner — the Store Accountant must re-sign Step 1 before Step 2 can be approved."
              : vi
                ? "Bước 2 cần Chủ quán ký (Checker)."
                : "Step 2 requires the Store Owner (Checker)."}
        </span>
      ) : null}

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

import { useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { trActorName, trProposalAction } from "../../../shared/i18n/domainLabels";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { ApprovalRowActions } from "../components/ApprovalRowActions";
import { useApprovals, useCloseApprovalMutation, useDecideApprovalMutation } from "../hooks";

const STATUS_LABEL: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    PENDING: "Chờ duyệt",
    AWAITING_SECOND_APPROVER: "Chờ chủ quán duyệt",
    APPROVED: "Đã duyệt",
    CLOSED: "Đã đóng",
    REJECTED: "Đã từ chối",
  },
  en: {
    PENDING: "Pending",
    AWAITING_SECOND_APPROVER: "Awaiting Store Owner",
    APPROVED: "Approved",
    CLOSED: "Closed",
    REJECTED: "Rejected",
  },
};

export function ApprovalsPage() {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const { session, switchRole } = useSession();
  const approvalsQuery = useApprovals(session.merchantId);
  const decideMutation = useDecideApprovalMutation(session.merchantId);
  const closeMutation = useCloseApprovalMutation(session.merchantId);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");

  const rawItems = approvalsQuery.data?.approvals ?? [];
  const items = sortDir === "descending" ? rawItems : [...rawItems].reverse();

  const handleApprove = async (approvalId: string) => {
    setNotice(null);
    try {
      const res = await decideMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        decision: "approve",
        note: vi
          ? `Phê duyệt bởi ${session.actorName}`
          : `Approved by ${trActorName(session.actorName, locale)}`,
      });
      setNotice({
        kind: "success",
        text: vi
          ? `Đã cập nhật phiếu ${res.approval.approval_id} → ${STATUS_LABEL.vi[res.approval.status] ?? res.approval.status}.`
          : `Updated ticket ${res.approval.approval_id} → ${STATUS_LABEL.en[res.approval.status] ?? res.approval.status}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Không thể phê duyệt hồ sơ."
            : "Could not approve ticket.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleReject = async (approvalId: string, reason: string) => {
    setNotice(null);
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setNotice({
        kind: "error",
        text: vi
          ? "Vui lòng nhập lý do từ chối trước khi xác nhận."
          : "Please enter a rejection reason before confirming.",
      });
      return;
    }
    try {
      await decideMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        decision: "reject",
        note: trimmedReason,
      });
      setNotice({
        kind: "success",
        text: vi ? `Đã từ chối phiếu ${approvalId}.` : `Rejected ticket ${approvalId}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Lỗi từ chối hồ sơ."
            : "Failed to reject ticket.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleCloseCase = async (approvalId: string, proofRef: string) => {
    setNotice(null);
    const trimmedProof = proofRef.trim();
    if (!trimmedProof) {
      setNotice({
        kind: "error",
        text: vi
          ? "Vui lòng nhập mã chứng từ thực tế (ví dụ: BNK-REF-001 hoặc UNC-2026) trước khi đóng hồ sơ."
          : "Please enter an external settlement reference (e.g. BNK-REF-001) before closing.",
      });
      return;
    }
    try {
      await closeMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        proofRef: trimmedProof,
      });
      setNotice({
        kind: "success",
        text: vi
          ? `Đã đóng hồ sơ ${approvalId} kèm mã chứng từ ${trimmedProof}.`
          : `Closed ticket ${approvalId} with proof reference ${trimmedProof}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Lỗi đóng hồ sơ."
            : "Failed to close ticket.";
      setNotice({ kind: "error", text: msg });
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("approvalsTitle")}</h1>
          <span className="meta-tag">
            <strong>{trActorName(session.actorName, locale)}</strong> ·{" "}
            {vi ? ROLE_ACTORS[session.role].labelVi : ROLE_ACTORS[session.role].labelEn}
          </span>
        </div>

        <div
          className="seg-tabs"
          role="group"
          aria-label={vi ? "Chuyển nhanh người ký duyệt" : "Quick signer switch"}
        >
          <button
            type="button"
            className={`seg-tab${session.role === "merchant_accountant" ? " is-active" : ""}`}
            onClick={() => switchRole("merchant_accountant")}
          >
            {vi ? "Kế toán (Người lập)" : "Accountant (Maker)"}
          </button>
          <button
            type="button"
            className={`seg-tab${session.role === "merchant_owner" ? " is-active" : ""}`}
            onClick={() => switchRole("merchant_owner")}
          >
            {vi ? "Chủ quán (Người duyệt cuối)" : "Store Owner (Checker)"}
          </button>
        </div>
      </div>

      {notice ? (
        <div className={`banner ${notice.kind}`} role="alert">
          <span>{notice.text.replace(/\s*—\s*/g, " · ")}</span>
        </div>
      ) : null}

      <section className="ledger-sheet">
        <div
          className="table-scroll"
          role="region"
          aria-label={vi ? "Hàng đợi phê duyệt Maker-Checker" : "Maker-Checker approval queue"}
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <SortHeader
                  label={vi ? "Hồ sơ & Đơn" : "Ticket & Order"}
                  direction={sortDir}
                  onToggle={() =>
                    setSortDir((d) => (d === "descending" ? "ascending" : "descending"))
                  }
                />
                <th scope="col">{vi ? "Đề xuất xử lý" : "Proposed Action"}</th>
                <th scope="col" className="num">
                  {vi ? "Giá trị" : "Amount"}
                </th>
                <th scope="col">{vi ? "Chữ ký" : "Sign-offs"}</th>
                <th scope="col">{vi ? "Trạng thái" : "State"}</th>
                <th scope="col">{vi ? "Thao tác" : "Actions"}</th>
              </tr>
            </thead>
            <tbody>
              {items.length > 0 ? (
                items.map((item) => (
                  <tr key={item.approval_id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        <span className="mono" style={{ fontWeight: 600 }} translate="no">
                          {item.approval_id}
                        </span>
                        <span
                          className="mono"
                          style={{ fontSize: 11.5, color: "var(--fg-muted)" }}
                          translate="no"
                        >
                          {item.order_id}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <div>
                          <PriorityBadge
                            priority={item.proposal.priority}
                            rootCauseCode={item.proposal.root_cause_code}
                            label={vi ? item.proposal.root_cause_name_vi : undefined}
                          />
                        </div>
                        <span style={{ fontSize: 12, color: "var(--fg-secondary)" }}>
                          {trProposalAction(item.proposal, locale).replace(/\s*—\s*/g, " · ")}
                        </span>
                      </div>
                    </td>
                    <td className="num mono" style={{ fontWeight: 600 }}>
                      {formatVnd(item.proposal.amount_at_stake_vnd, locale)}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12 }}>
                        <span>
                          {vi ? "Bước 1:" : "Step 1:"}{" "}
                          {item.approver_1
                            ? trActorName(item.approver_1, locale)
                            : vi
                              ? "Chưa ký"
                              : "Unsigned"}
                        </span>
                        {item.required_approvers >= 2 ? (
                          <span>
                            {vi ? "Bước 2:" : "Step 2:"}{" "}
                            {item.approver_2
                              ? trActorName(item.approver_2, locale)
                              : vi
                                ? "Chờ chủ quán"
                                : "Awaiting Owner"}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className="meta-tag">
                        {STATUS_LABEL[locale][item.status] ?? item.status}
                      </span>
                    </td>
                    <td>
                      <ApprovalRowActions
                        item={item}
                        isBusy={decideMutation.isPending || closeMutation.isPending}
                        onApprove={(id) => void handleApprove(id)}
                        onReject={(id, reason) => void handleReject(id, reason)}
                        onCloseCase={(id, proof) => void handleCloseCase(id, proof)}
                      />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 32 }}>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 10,
                        color: "var(--fg-secondary)",
                      }}
                    >
                      <span>
                        {vi
                          ? "Chưa có phiếu chờ duyệt cho "
                          : "No pending approvals for "}
                        <strong className="mono" translate="no">
                          {session.merchantId}
                        </strong>
                        .
                      </span>
                      <Link to="/" className="btn btn-sm btn-primary">
                        {vi ? "Về Đối soát" : "Go to Reconciliation"}
                      </Link>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

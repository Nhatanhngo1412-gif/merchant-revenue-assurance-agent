import { useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { ApprovalRowActions } from "../components/ApprovalRowActions";
import { useApprovals, useCloseApprovalMutation, useDecideApprovalMutation } from "../hooks";

const STATUS_LABEL_VI: Record<string, string> = {
  PENDING: "Chờ duyệt",
  AWAITING_SECOND_APPROVER: "Chờ chủ quán duyệt",
  APPROVED: "Đã duyệt",
  CLOSED: "Đã đóng",
  REJECTED: "Đã từ chối",
};

export function ApprovalsPage() {
  const { locale, t } = useI18n();
  const { session, switchRole } = useSession();
  const approvalsQuery = useApprovals(session.merchantId);
  const decideMutation = useDecideApprovalMutation(session.merchantId);
  const closeMutation = useCloseApprovalMutation(session.merchantId);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const items = approvalsQuery.data?.approvals ?? [];

  const handleApprove = async (approvalId: string) => {
    setNotice(null);
    try {
      const res = await decideMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        decision: "approve",
        note: `Phê duyệt bởi ${session.actorName}`,
      });
      setNotice({
        kind: "success",
        text: `Đã cập nhật phiếu ${res.approval.approval_id} → ${STATUS_LABEL_VI[res.approval.status] ?? res.approval.status}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : "Không thể phê duyệt hồ sơ.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleReject = async (approvalId: string, reason: string) => {
    setNotice(null);
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setNotice({ kind: "error", text: "Vui lòng nhập lý do từ chối trước khi xác nhận." });
      return;
    }
    try {
      await decideMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        decision: "reject",
        note: trimmedReason,
      });
      setNotice({ kind: "success", text: `Đã từ chối phiếu ${approvalId}.` });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Lỗi từ chối hồ sơ.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleCloseCase = async (approvalId: string, proofRef: string) => {
    setNotice(null);
    const trimmedProof = proofRef.trim();
    if (!trimmedProof) {
      setNotice({
        kind: "error",
        text: "Vui lòng nhập mã chứng từ thực tế (ví dụ: BNK-REF-001 hoặc UNC-2026) trước khi đóng hồ sơ.",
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
        text: `Đã đóng hồ sơ ${approvalId} kèm mã chứng từ ${trimmedProof}.`,
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Lỗi đóng hồ sơ.";
      setNotice({ kind: "error", text: msg });
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("approvalsTitle")}</h1>
          <span className="meta-tag">
            <strong>{session.actorName}</strong> · {ROLE_ACTORS[session.role].labelVi}
          </span>
        </div>

        <div className="seg-tabs" role="group" aria-label="Chuyển nhanh người ký duyệt">
          <button
            type="button"
            className={`seg-tab${session.role === "merchant_accountant" ? " is-active" : ""}`}
            onClick={() => switchRole("merchant_accountant")}
          >
            Kế toán (Người lập)
          </button>
          <button
            type="button"
            className={`seg-tab${session.role === "merchant_owner" ? " is-active" : ""}`}
            onClick={() => switchRole("merchant_owner")}
          >
            Chủ quán (Người duyệt cuối)
          </button>
        </div>
      </div>

      {notice ? (
        <div className={`banner ${notice.kind}`} role="alert">
          <span>{notice.text}</span>
        </div>
      ) : null}

      <section className="ledger-sheet">
        <div
          className="table-scroll"
          role="region"
          aria-label="Hàng đợi phê duyệt Maker-Checker"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Hồ sơ & Đơn</th>
                <th scope="col">Đề xuất xử lý</th>
                <th scope="col" className="num">
                  Giá trị
                </th>
                <th scope="col">Chữ ký</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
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
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }} translate="no">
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
                            label={item.proposal.root_cause_name_vi}
                          />
                        </div>
                        <span style={{ fontSize: 12, color: "var(--fg-secondary)" }}>
                          {item.proposal.recommended_action}
                        </span>
                      </div>
                    </td>
                    <td className="num mono" style={{ fontWeight: 600 }}>
                      {formatVnd(item.proposal.amount_at_stake_vnd, locale)}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12 }}>
                        <span>Bước 1: {item.approver_1 ?? "Chưa ký"}</span>
                        {item.required_approvers >= 2 ? (
                          <span>Bước 2: {item.approver_2 ?? "Chờ chủ quán"}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className="meta-tag">
                        {STATUS_LABEL_VI[item.status] ?? item.status}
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
                        gap: 8,
                        color: "var(--fg-secondary)",
                      }}
                    >
                      <span>
                        Chưa có phiếu chờ duyệt nào cho cửa hàng{" "}
                        <strong className="mono" translate="no">
                          {session.merchantId}
                        </strong>
                        .
                      </span>
                      <span style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>
                        Hãy tải bảng kê ở mục Đối soát, nhờ AI kiểm tra đơn lệch rồi bấm{" "}
                        <strong>“Bước 4: Gửi người duyệt”</strong> để tạo phiếu mới.
                      </span>
                      <Link to="/" className="btn btn-sm btn-primary" style={{ marginTop: 4 }}>
                        Về màn hình Đối soát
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

import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { ROLE_ACTORS, useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { ApprovalRowActions } from "../components/ApprovalRowActions";
import { useApprovals, useCloseApprovalMutation, useDecideApprovalMutation } from "../hooks";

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
        text: `Đã cập nhật hồ sơ ${res.approval.approval_id} → ${res.approval.status}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? `[HTTP ${err.status}] ${err.message}`
          : "Không thể phê duyệt hồ sơ.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleReject = async (approvalId: string, reason: string) => {
    setNotice(null);
    try {
      await decideMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        decision: "reject",
        note: reason,
      });
      setNotice({ kind: "success", text: `Đã từ chối hồ sơ ${approvalId}.` });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? `[HTTP ${err.status}] ${err.message}` : "Lỗi từ chối.";
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleCloseCase = async (approvalId: string, proofRef: string) => {
    setNotice(null);
    try {
      await closeMutation.mutateAsync({
        merchantId: session.merchantId,
        approvalId,
        proofRef,
      });
      setNotice({
        kind: "success",
        text: `Đã đóng hồ sơ ${approvalId} với mã chứng từ ${proofRef}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? `[HTTP ${err.status}] ${err.message}`
          : "Lỗi đóng hồ sơ.";
      setNotice({ kind: "error", text: msg });
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("approvalsTitle")}</h1>
          <p className="page-subtitle">
            {t("approvalsSubtitle")} Đang thao tác dưới tên:{" "}
            <strong>{session.actorName}</strong> ({ROLE_ACTORS[session.role].labelVi}).
          </p>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => switchRole("merchant_accountant")}
          >
            Chuyển sang Kế toán (Maker L1)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => switchRole("merchant_owner")}
          >
            Chuyển sang Chủ cửa hàng (Checker L2)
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
                <th scope="col">Mã hồ sơ & Đơn</th>
                <th scope="col">Nguyên nhân & Ưu tiên</th>
                <th scope="col" className="num">
                  Giá trị liên quan
                </th>
                <th scope="col">Quy trình Maker-Checker</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác phê duyệt</th>
              </tr>
            </thead>
            <tbody>
              {items.length > 0 ? (
                items.map((item) => (
                  <tr key={item.approval_id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="mono" style={{ fontWeight: 600 }} translate="no">
                          {item.approval_id}
                        </span>
                        <span className="mono" style={{ fontSize: 12 }} translate="no">
                          Đơn: {item.order_id}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <div>
                          <PriorityBadge
                            priority={item.proposal.priority}
                            label={item.proposal.root_cause_code}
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
                        <span>
                          Yêu cầu: <strong>{item.required_approvers} người duyệt</strong>
                        </span>
                        <span>Bước 1 (Maker): {item.approver_1 ?? "Chưa duyệt"}</span>
                        {item.required_approvers >= 2 ? (
                          <span>Bước 2 (Checker): {item.approver_2 ?? "Chờ người thứ 2 độc lập"}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className="mono" style={{ fontSize: 12, fontWeight: 600 }} translate="no">
                        {item.status}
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
                  <td colSpan={6} style={{ textAlign: "center", padding: 28 }}>
                    Chưa có hồ sơ phê duyệt nào cho cửa hàng {session.merchantId}.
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

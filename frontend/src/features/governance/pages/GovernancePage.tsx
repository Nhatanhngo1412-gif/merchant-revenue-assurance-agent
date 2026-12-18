import { ShieldAlert } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { ApiClientError } from "../../../shared/http/apiClient";
import { probeCrossTenantRead } from "../api";
import { ConsentControlPanel } from "../components/ConsentControlPanel";
import { useAuditEvents, useConsents, useUpdateConsentMutation } from "../hooks";

export function GovernancePage() {
  const { t } = useI18n();
  const { session, switchRole } = useSession();
  const queryClient = useQueryClient();
  const consentsQuery = useConsents(session.merchantId);
  const auditQuery = useAuditEvents(session.merchantId);
  const updateConsent = useUpdateConsentMutation(session.merchantId);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const handleToggleConsent = async (scope: string, granted: boolean) => {
    setBanner(null);
    try {
      await updateConsent.mutateAsync({
        merchantId: session.merchantId,
        scope,
        granted,
      });
      setBanner({
        kind: "success",
        text: `Đã ${granted ? "cấp quyền" : "thu hồi"} ${scope} và ghi vào Nhật ký Kiểm toán bất biến.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? `[HTTP ${err.status}] ${err.message}`
          : "Không thể thay đổi Consent.";
      setBanner({ kind: "error", text: msg });
    }
  };

  const handleTestCrossTenant403 = async () => {
    const otherMerchant = session.merchantId === "MCH-011" ? "MCH-018" : "MCH-011";
    try {
      await probeCrossTenantRead(session.merchantId, otherMerchant);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBanner({
          kind: "error",
          text: `[Kiểm chứng Tenant Isolation BR-08 · HTTP ${err.status}] ${err.message}`,
        });
        void queryClient.invalidateQueries({ queryKey: ["audit-events", session.merchantId] });
      }
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("governanceTitle")}</h1>
          <p className="page-subtitle">{t("governanceSubtitle")}</p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => switchRole("merchant_owner")}
          >
            Chuyển sang Chủ cửa hàng (Owner)
          </button>
          <button
            type="button"
            className="btn btn-sm btn-has-icon"
            onClick={() => void handleTestCrossTenant403()}
          >
            <ShieldAlert size={14} aria-hidden="true" />
            Thử đọc chéo cửa hàng khác (Chặn HTTP 403)
          </button>
        </div>
      </div>

      {banner ? (
        <div className={`banner ${banner.kind}`} role="alert">
          <span>{banner.text}</span>
        </div>
      ) : null}

      <ConsentControlPanel
        consents={consentsQuery.data?.consents ?? []}
        isBusy={updateConsent.isPending}
        onToggle={(scope, granted) => void handleToggleConsent(scope, granted)}
      />

      <section className="ledger-sheet">
        <div className="ledger-toolbar">
          <strong>
            Nhật ký Kiểm toán Bất biến (Append-Only Audit Ledger ·{" "}
            {auditQuery.data?.count ?? 0} sự kiện)
          </strong>
        </div>
        <div
          className="table-scroll"
          role="region"
          aria-label="Nhật ký kiểm toán bất biến"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Mã sự kiện & Thời gian</th>
                <th scope="col">Người thực hiện</th>
                <th scope="col">Hành động</th>
                <th scope="col">Đơn / Chứng từ</th>
                <th scope="col">Chi tiết đã ẩn PII</th>
              </tr>
            </thead>
            <tbody>
              {(auditQuery.data?.events ?? []).length > 0 ? (
                auditQuery.data!.events.map((ev) => (
                  <tr key={ev.event_id}>
                    <td>
                      <span className="mono" style={{ fontWeight: 600 }} translate="no">
                        {ev.event_id}
                      </span>
                      <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                        {ev.created_at.slice(0, 19).replace("T", " ")}
                      </div>
                    </td>
                    <td>{ev.actor}</td>
                    <td>
                      <code translate="no">{ev.action}</code>
                    </td>
                    <td className="mono" translate="no">
                      {ev.order_id ?? (ev.source_record_ids.join(", ") || "—")}
                    </td>
                    <td>
                      <code style={{ fontSize: 11.5 }} translate="no">
                        {JSON.stringify(ev.payload)}
                      </code>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24 }}>
                    Chưa phát sinh sự kiện kiểm toán mới trong phiên hiện tại.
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

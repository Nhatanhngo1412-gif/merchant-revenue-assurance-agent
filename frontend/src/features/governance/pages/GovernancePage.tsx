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
        text: `Đã ${granted ? "cấp quyền" : "thu hồi"} ${scope}.`,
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
          text: `[BR-08 · HTTP ${err.status}] ${err.message}`,
        });
        void queryClient.invalidateQueries({ queryKey: ["audit-events", session.merchantId] });
      }
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("governanceTitle")}</h1>
          <span className="meta-tag mono" translate="no">
            {session.merchantId}
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => switchRole("merchant_owner")}
          >
            Đổi sang vai Chủ quán
          </button>
          <button
            type="button"
            className="btn btn-sm btn-has-icon"
            onClick={() => void handleTestCrossTenant403()}
          >
            <ShieldAlert size={13} aria-hidden="true" />
            Thử xem dữ liệu quán khác (sẽ bị chặn)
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
          <strong>Lịch sử thao tác đã lưu ({auditQuery.data?.count ?? 0})</strong>
        </div>
        <div
          className="table-scroll"
          role="region"
          aria-label="Lịch sử thao tác đã lưu"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Mã sự kiện</th>
                <th scope="col">Người thực hiện</th>
                <th scope="col">Thao tác</th>
                <th scope="col">Mã chứng từ</th>
                <th scope="col">Chi tiết (đã ẩn thông tin khách)</th>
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
                    Chưa phát sinh sự kiện mới.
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

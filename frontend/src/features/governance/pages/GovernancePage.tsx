import { ShieldAlert } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { probeCrossTenantRead } from "../api";
import { ConsentControlPanel } from "../components/ConsentControlPanel";
import { useAuditEvents, useConsents, useUpdateConsentMutation } from "../hooks";

const SCOPE_TITLE_VI: Record<string, string> = {
  SME_LENDING_VERIFIED_REVENUE: "Chia sẻ doanh thu sạch để xét hạn mức vay",
  RECONCILIATION: "Tự động đối soát tiền hàng theo 6 kênh bán",
  VPBANK_PRODUCT_FIT: "Gợi ý giải pháp thu tiền giúp giảm phí",
};

const ACTION_LABEL_VI: Record<string, { label: string; isBlock?: boolean }> = {
  ai_agent_order_investigated: { label: "Trợ lý AI kiểm tra chứng từ đơn hàng" },
  ai_channel_advisory_generated: { label: "Trợ lý AI phân tích & tư vấn 6 kênh bán" },
  ai_household_owner_qa_answered: { label: "Trợ lý AI giải đáp câu hỏi chủ quán" },
  ai_root_cause_disagreement_escalated: {
    label: "AI phản biện nguyên nhân — chuyển người kiểm tra",
    isBlock: true,
  },
  btc_bundle_ingested: { label: "Nạp bộ dữ liệu nhiều bảng BTC" },
  batch_file_ingested: { label: "Tải bảng kê Excel / CSV lên đối soát" },
  uploaded_trial_orders_cleared: { label: "Xóa dữ liệu bảng kê thử nghiệm" },
  approval_created: { label: "Tạo phiếu đề xuất chờ duyệt" },
  approval_approved: { label: "Phê duyệt hoàn tất (1 cấp)" },
  approval_first_approved: { label: "Duyệt bước 1 (Kế toán)" },
  approval_second_approved: { label: "Duyệt bước 2 độc lập (Chủ quán)" },
  approval_rejected: { label: "Từ chối phiếu đề xuất" },
  approval_closed: { label: "Đóng hồ sơ kèm mã chứng từ" },
  maker_checker_self_approval_blocked: {
    label: "Chặn tự duyệt cả 2 bước trên cùng phiếu",
    isBlock: true,
  },
  consent_granted: { label: "Chủ quán bật quyền chia sẻ dữ liệu" },
  consent_revoked: { label: "Chủ quán thu hồi quyền chia sẻ" },
  unauthorized_consent_toggle_blocked: {
    label: "Chặn vai trò ngoài Chủ quán tự bật chia sẻ",
    isBlock: true,
  },
  cross_tenant_access_blocked: {
    label: "Chặn xem chéo dữ liệu cửa hàng khác",
    isBlock: true,
  },
  evidence_pack_exported: { label: "Xuất gói chứng từ đối chiếu" },
  system_seed: { label: "Khởi tạo dữ liệu đối soát ban đầu" },
};

function summarizeAuditPayload(
  action: string,
  payload: Record<string, unknown>,
  locale: "vi" | "en",
  sourceRecordIds?: string[],
  eventMerchantId?: string,
): string {
  if (action === "ai_agent_order_investigated") {
    const tools = Number(payload.readonly_tools_used ?? payload.tools_used ?? 0);
    const exposure = Number(payload.open_exposure_vnd ?? 0);
    const mode = payload.ai_mode === "live_tool_calling" ? "AI trực tiếp" : "Chế độ nội bộ";
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote = grCnt > 0 ? ` · Guardrail đã tự chặn ${grCnt} sai lệch` : " · Đạt đủ chốt an toàn";
    return `${mode} · Đã mở ${tools} nguồn chứng từ · Chênh lệch ${formatVnd(exposure, locale)}${grNote}`;
  }
  if (action === "ai_channel_advisory_generated") {
    const mode = payload.ai_mode === "live_tool_calling" ? "AI trực tiếp" : "Phân tích nội bộ";
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote = grCnt > 0 ? ` · Guardrail kiểm soát ${grCnt} mục` : " · Đạt kiểm định Market-First";
    return `${mode} · Đã tư vấn tối ưu 6 kênh bán & giải pháp VPBank${grNote}`;
  }
  if (action === "ai_household_owner_qa_answered") {
    const mode = payload.ai_mode === "live_tool_calling" ? "AI trực tiếp" : "Sổ sách Python";
    const model = String(payload.model ?? "").trim();
    const preview = String(payload.question_preview ?? "").trim();
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote = grCnt > 0 ? ` · Guardrail kiểm soát ${grCnt} mục` : " · Đạt đủ chốt an toàn";
    return `${mode}${model ? ` (${model})` : ""}${preview ? ` · "${preview}"` : ""}${grNote}`;
  }
  if (action === "ai_root_cause_disagreement_escalated") {
    const pyRc = String(payload.python_root_cause ?? "");
    const aiRc = String(payload.ai_proposed_root_cause ?? "NEEDS_HUMAN_REVIEW");
    return `Python khóa ${pyRc} · AI đề xuất xem xét ${aiRc} — giữ nguyên sổ, chuyển người duyệt kiểm tra`;
  }
  if (action === "btc_bundle_ingested") {
    const files = Number(payload.file_count ?? 0);
    const orders = Number(payload.total_orders ?? 0);
    const merchants = Number(payload.total_merchants ?? 0);
    return `Đã ghép ${files} tệp cho ${merchants} cửa hàng (${orders} đơn hàng)`;
  }
  if (action === "batch_file_ingested") {
    const filename = String(payload.filename ?? "bảng kê");
    const cnt = Number(payload.ingested_count ?? 0);
    const exc = Number(payload.exception_count ?? 0);
    return `File ${filename}: ${cnt} đơn (${exc} đơn cần xử lý)`;
  }
  if (action === "uploaded_trial_orders_cleared") {
    return `Đã dọn ${Number(payload.removed_count ?? 0)} đơn thử nghiệm khỏi bảng đối soát`;
  }
  if (action === "consent_granted" || action === "consent_revoked") {
    const scope = String(payload.scope ?? "");
    return SCOPE_TITLE_VI[scope] ?? scope;
  }
  if (action === "cross_tenant_access_blocked") {
    const actorMid = String(payload.actor_merchant_id ?? "").trim() || "phiên hiện tại";
    const targetMid =
      String(
        payload.target_merchant_id ??
          payload.attempted_merchant_id ??
          sourceRecordIds?.find((id) => id.startsWith("MCH-") && id !== actorMid) ??
          eventMerchantId ??
          "",
      ).trim() || "cửa hàng khác";
    return `Chặn phiên của ${actorMid} truy cập sang dữ liệu của ${targetMid}`;
  }
  if (action === "unauthorized_consent_toggle_blocked") {
    const scope = String(
      payload.scope ??
        sourceRecordIds?.find((id) => id in SCOPE_TITLE_VI) ??
        "",
    ).trim();
    const label = SCOPE_TITLE_VI[scope] ?? (scope || "chia sẻ dữ liệu");
    return `Từ chối tự bật quyền "${label}" do không phải Chủ cửa hàng`;
  }
  if (action === "maker_checker_self_approval_blocked") {
    return `Một người không thể tự ký duyệt cả bước 1 và bước 2 cho cùng hồ sơ`;
  }
  if (action === "approval_closed") {
    const proof = String(payload.proof_ref ?? "");
    return proof ? `Đã đối chiếu mã chứng từ đóng hồ sơ: ${proof}` : "Đã đóng hồ sơ sau khi duyệt";
  }
  if (
    action === "approval_created" ||
    action === "approval_approved" ||
    action === "approval_first_approved" ||
    action === "approval_second_approved" ||
    action === "approval_rejected"
  ) {
    const rawNote = payload.comment ?? payload.note;
    const note = typeof rawNote === "string" && rawNote.trim() ? rawNote.trim() : "";
    const apId = typeof payload.approval_id === "string" ? payload.approval_id : "";
    const req =
      typeof payload.required_approvers === "number"
        ? `Cần ${payload.required_approvers} người duyệt`
        : "";
    return [apId, req, note].filter(Boolean).join(" · ") || "Đã ghi nhận thao tác phê duyệt";
  }
  if (action === "evidence_pack_exported") {
    return "Đã tải gói hồ sơ chứng từ có mã kiểm tra toàn vẹn";
  }
  const entries = Object.entries(payload)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return entries.join(" · ") || "Đã lưu vào nhật ký kiểm soát";
}

export function GovernancePage() {
  const { locale, t } = useI18n();
  const { session, switchRole } = useSession();
  const queryClient = useQueryClient();
  const consentsQuery = useConsents(session.merchantId);
  const auditQuery = useAuditEvents(session.merchantId);
  const updateConsent = useUpdateConsentMutation(session.merchantId);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const handleToggleConsent = async (scope: string, granted: boolean) => {
    setBanner(null);
    const label = SCOPE_TITLE_VI[scope] ?? scope;
    try {
      await updateConsent.mutateAsync({
        merchantId: session.merchantId,
        scope,
        granted,
      });
      setBanner({
        kind: "success",
        text: `Đã ${granted ? "bật quyền" : "thu hồi quyền"} "${label}".`,
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Không thể thay đổi quyền chia sẻ.";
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
          text: err.message,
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
                <th scope="col">Thời gian & Mã</th>
                <th scope="col">Người thực hiện</th>
                <th scope="col">Hoạt động</th>
                <th scope="col">Mã chứng từ</th>
                <th scope="col">Tóm tắt (đã ẩn thông tin khách)</th>
              </tr>
            </thead>
            <tbody>
              {(auditQuery.data?.events ?? []).length > 0 ? (
                auditQuery.data!.events.map((ev) => {
                  const actionMeta = ACTION_LABEL_VI[ev.action] ?? { label: ev.action };
                  const summaryText = summarizeAuditPayload(
                    ev.action,
                    ev.payload,
                    locale,
                    ev.source_record_ids,
                    ev.merchant_id,
                  );
                  return (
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
                        <span className={actionMeta.isBlock ? "prio-badge prio-P0" : "meta-tag"}>
                          {actionMeta.label}
                        </span>
                      </td>
                      <td className="mono" translate="no">
                        {ev.order_id ?? (ev.source_record_ids.join(", ") || "—")}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{ fontSize: 12.5 }}>{summaryText}</span>
                          <details style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                            <summary style={{ cursor: "pointer" }}>Xem dữ liệu gốc</summary>
                            <pre className="code-box" style={{ marginTop: 4, maxHeight: 110 }} translate="no">
                              {JSON.stringify(ev.payload, null, 2)}
                            </pre>
                          </details>
                        </div>
                      </td>
                    </tr>
                  );
                })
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

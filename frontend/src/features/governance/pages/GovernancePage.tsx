import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { trActorName } from "../../../shared/i18n/domainLabels";
import { hasVietnameseText } from "../../../shared/i18n/activeLocale";
import { probeCrossTenantRead } from "../api";
import { ConsentControlPanel } from "../components/ConsentControlPanel";
import { useAuditEvents, useConsents, useUpdateConsentMutation } from "../hooks";

const SCOPE_TITLE: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    SME_LENDING_VERIFIED_REVENUE: "Chia sẻ doanh thu sạch để xét hạn mức vay",
    RECONCILIATION: "Tự động đối soát tiền hàng theo 6 kênh bán",
    VPBANK_PRODUCT_FIT: "Gợi ý giải pháp thu tiền giúp giảm phí",
  },
  en: {
    SME_LENDING_VERIFIED_REVENUE: "Share verified revenue for SME lending",
    RECONCILIATION: "Automated reconciliation across 6 sales channels",
    VPBANK_PRODUCT_FIT: "Channel fee optimization & VPBank product fit",
  },
};

const ACTION_LABEL: Record<string, { vi: string; en: string; isBlock?: boolean }> = {
  ai_agent_order_investigated: {
    vi: "Trợ lý AI kiểm tra chứng từ đơn hàng",
    en: "AI Agent inspected order records",
  },
  ai_channel_advisory_generated: {
    vi: "Trợ lý AI phân tích & tư vấn 6 kênh bán",
    en: "AI Agent generated 6-channel advisory",
  },
  ai_household_owner_qa_answered: {
    vi: "Trợ lý AI giải đáp câu hỏi chủ quán",
    en: "AI Assistant answered owner Q&A",
  },
  ai_root_cause_disagreement_escalated: {
    vi: "AI phản biện nguyên nhân: chuyển người kiểm tra",
    en: "AI second-opinion disagreement: escalated to human",
    isBlock: true,
  },
  btc_bundle_ingested: {
    vi: "Nạp bộ dữ liệu nhiều bảng BTC",
    en: "Ingested multi-table BTC dataset",
  },
  batch_file_ingested: {
    vi: "Tải bảng kê Excel / CSV lên đối soát",
    en: "Uploaded Excel / CSV sheet for reconciliation",
  },
  uploaded_trial_orders_cleared: {
    vi: "Xóa dữ liệu bảng kê thử nghiệm",
    en: "Cleared uploaded trial sheet orders",
  },
  approval_created: {
    vi: "Tạo phiếu đề xuất chờ duyệt",
    en: "Created approval proposal",
  },
  approval_approved: {
    vi: "Phê duyệt hoàn tất (1 cấp)",
    en: "Single-level approval completed",
  },
  approval_first_approved: {
    vi: "Duyệt bước 1 (Kế toán)",
    en: "Step 1 approved (Accountant)",
  },
  approval_first_reassigned: {
    vi: "Kế toán ký lại bước 1 (thay chữ ký chủ quán)",
    en: "Step 1 re-signed (Accountant replaced Store Owner)",
  },
  approval_second_approved: {
    vi: "Duyệt bước 2 độc lập (Chủ quán)",
    en: "Step 2 approved (Store Owner)",
  },
  approval_rejected: {
    vi: "Từ chối phiếu đề xuất",
    en: "Rejected approval proposal",
  },
  approval_closed: {
    vi: "Đóng hồ sơ kèm mã chứng từ",
    en: "Closed ticket with proof reference",
  },
  maker_checker_self_approval_blocked: {
    vi: "Chặn tự duyệt cả 2 bước trên cùng phiếu",
    en: "Blocked self-approval on dual-signer ticket",
    isBlock: true,
  },
  consent_granted: {
    vi: "Chủ quán bật quyền chia sẻ dữ liệu",
    en: "Store Owner granted data sharing consent",
  },
  consent_revoked: {
    vi: "Chủ quán thu hồi quyền chia sẻ",
    en: "Store Owner revoked data sharing consent",
  },
  unauthorized_consent_toggle_blocked: {
    vi: "Chặn vai trò ngoài Chủ quán tự bật chia sẻ",
    en: "Blocked non-Owner role from toggling consent",
    isBlock: true,
  },
  cross_tenant_access_blocked: {
    vi: "Chặn xem chéo dữ liệu cửa hàng khác",
    en: "Blocked cross-tenant store data read",
    isBlock: true,
  },
  evidence_pack_exported: {
    vi: "Xuất gói chứng từ đối chiếu",
    en: "Exported SHA-256 evidence pack",
  },
  system_seed: {
    vi: "Khởi tạo dữ liệu đối soát ban đầu",
    en: "Initialized baseline reconciliation ledger",
  },
};

function summarizeAuditPayload(
  action: string,
  payload: Record<string, unknown>,
  locale: "vi" | "en",
  sourceRecordIds?: string[],
  eventMerchantId?: string,
): string {
  const vi = locale === "vi";
  if (action === "ai_agent_order_investigated") {
    const tools = Number(payload.readonly_tools_used ?? payload.tools_used ?? 0);
    const exposure = Number(payload.open_exposure_vnd ?? 0);
    const mode =
      payload.ai_mode === "live_tool_calling"
        ? vi
          ? "AI trực tiếp"
          : "Live AI"
        : vi
          ? "Chế độ nội bộ"
          : "Built-in mode";
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote =
      grCnt > 0
        ? vi
          ? ` · Guardrail đã tự chặn ${grCnt} sai lệch`
          : ` · Guardrails intervened (${grCnt})`
        : vi
          ? " · Đạt đủ chốt an toàn"
          : " · All safety checks passed";
    return vi
      ? `${mode} · Đã mở ${tools} nguồn chứng từ · Chênh lệch ${formatVnd(exposure, locale)}${grNote}`
      : `${mode} · Checked ${tools} sources · Variance ${formatVnd(exposure, locale)}${grNote}`;
  }
  if (action === "ai_channel_advisory_generated") {
    const mode =
      payload.ai_mode === "live_tool_calling"
        ? vi
          ? "AI trực tiếp"
          : "Live AI"
        : vi
          ? "Phân tích nội bộ"
          : "Built-in analysis";
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote =
      grCnt > 0
        ? vi
          ? ` · Guardrail kiểm soát ${grCnt} mục`
          : ` · Guardrails adjusted ${grCnt} items`
        : vi
          ? " · Đạt kiểm định Market-First"
          : " · Verified Market-First";
    return vi
      ? `${mode} · Đã tư vấn tối ưu 6 kênh bán & giải pháp VPBank${grNote}`
      : `${mode} · Generated 6-channel & VPBank fit advisory${grNote}`;
  }
  if (action === "ai_household_owner_qa_answered") {
    const mode =
      payload.ai_mode === "live_tool_calling"
        ? vi
          ? "AI trực tiếp"
          : "Live AI"
        : vi
          ? "Đối chiếu nội bộ"
          : "Verified Ledger";
    const model = String(payload.model ?? "").trim();
    const preview = String(payload.question_preview ?? "").trim();
    const grCnt = Number(payload.guardrail_interventions_count ?? 0);
    const grNote =
      grCnt > 0
        ? vi
          ? ` · Guardrail kiểm soát ${grCnt} mục`
          : ` · Guardrails checked ${grCnt} items`
        : vi
          ? " · Đạt đủ chốt an toàn"
          : " · All safety checks passed";
    return `${mode}${model ? ` (${model})` : ""}${preview ? ` · "${preview}"` : ""}${grNote}`;
  }
  if (action === "ai_root_cause_disagreement_escalated") {
    const pyRc = String(payload.python_root_cause ?? "");
    const aiRc = String(payload.ai_proposed_root_cause ?? "NEEDS_HUMAN_REVIEW");
    return vi
      ? `Sổ chuẩn khóa ${pyRc} · AI đề xuất xem xét ${aiRc}: giữ nguyên sổ, chuyển người duyệt kiểm tra`
      : `Core rule locked ${pyRc} · AI suggested ${aiRc}: ledger preserved, escalated for human review`;
  }
  if (action === "btc_bundle_ingested") {
    const files = Number(payload.file_count ?? 0);
    const orders = Number(payload.total_orders ?? 0);
    const merchants = Number(payload.total_merchants ?? 0);
    return vi
      ? `Đã ghép ${files} tệp cho ${merchants} cửa hàng (${orders} đơn hàng)`
      : `Compiled ${files} files across ${merchants} stores (${orders} orders)`;
  }
  if (action === "batch_file_ingested") {
    const filename = String(payload.filename ?? (vi ? "bảng kê" : "sheet"));
    const cnt = Number(payload.ingested_count ?? 0);
    const exc = Number(payload.exception_count ?? 0);
    return vi
      ? `File ${filename}: ${cnt} đơn (${exc} đơn cần xử lý)`
      : `File ${filename}: ${cnt} orders (${exc} exceptions)`;
  }
  if (action === "uploaded_trial_orders_cleared") {
    return vi
      ? `Đã dọn ${Number(payload.removed_count ?? 0)} đơn thử nghiệm khỏi bảng đối soát`
      : `Removed ${Number(payload.removed_count ?? 0)} trial orders from ledger`;
  }
  if (action === "consent_granted" || action === "consent_revoked") {
    const scope = String(payload.scope ?? "");
    return SCOPE_TITLE[locale][scope] ?? scope;
  }
  if (action === "cross_tenant_access_blocked") {
    const actorMid =
      String(payload.actor_merchant_id ?? "").trim() || (vi ? "phiên hiện tại" : "active session");
    const targetMid =
      String(
        payload.target_merchant_id ??
          payload.attempted_merchant_id ??
          sourceRecordIds?.find((id) => id.startsWith("MCH-") && id !== actorMid) ??
          eventMerchantId ??
          "",
      ).trim() || (vi ? "cửa hàng khác" : "other store");
    return vi
      ? `Chặn phiên của ${actorMid} truy cập sang dữ liệu của ${targetMid}`
      : `Blocked session ${actorMid} from reading ${targetMid} data`;
  }
  if (action === "unauthorized_consent_toggle_blocked") {
    const scope = String(
      payload.scope ?? sourceRecordIds?.find((id) => id in SCOPE_TITLE.vi) ?? "",
    ).trim();
    const label =
      SCOPE_TITLE[locale][scope] ?? (scope || (vi ? "chia sẻ dữ liệu" : "data sharing"));
    return vi
      ? `Từ chối tự bật quyền "${label}" do không phải Chủ cửa hàng`
      : `Rejected toggling "${label}" because actor is not Store Owner`;
  }
  if (action === "maker_checker_self_approval_blocked") {
    return vi
      ? "Một người không thể tự ký duyệt cả bước 1 và bước 2 cho cùng hồ sơ"
      : "Single actor cannot sign both Step 1 and Step 2 on the same ticket";
  }
  if (action === "approval_closed") {
    const proof = String(payload.proof_ref ?? "");
    return proof
      ? vi
        ? `Đã đối chiếu mã chứng từ đóng hồ sơ: ${proof}`
        : `Verified closure proof reference: ${proof}`
      : vi
        ? "Đã đóng hồ sơ sau khi duyệt"
        : "Closed ticket after approval";
  }
  if (
    action === "approval_created" ||
    action === "approval_approved" ||
    action === "approval_first_approved" ||
    action === "approval_first_reassigned" ||
    action === "approval_second_approved" ||
    action === "approval_rejected"
  ) {
    const rawNote = payload.comment ?? payload.note;
    const rawNoteText = typeof rawNote === "string" && rawNote.trim() ? rawNote.trim() : "";
    const translatedNote =
      !vi && hasVietnameseText(rawNoteText) ? trActorName(rawNoteText, locale) : rawNoteText;
    const note =
      vi || !hasVietnameseText(translatedNote) ? translatedNote : "";
    const apId = typeof payload.approval_id === "string" ? payload.approval_id : "";
    const req =
      typeof payload.required_approvers === "number"
        ? vi
          ? `Cần ${payload.required_approvers} người duyệt`
          : `${payload.required_approvers} approvers required`
        : "";
    return (
      [apId, req, note].filter(Boolean).join(" · ") ||
      (vi ? "Đã ghi nhận thao tác phê duyệt" : "Recorded approval action")
    );
  }
  if (action === "evidence_pack_exported") {
    return vi
      ? "Đã tải gói hồ sơ chứng từ có mã kiểm tra toàn vẹn"
      : "Downloaded evidence pack with SHA-256 integrity hash";
  }
  const entries = Object.entries(payload)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => ({ k, v: typeof v === "object" ? JSON.stringify(v) : String(v) }))
    .filter(({ v }) => vi || !hasVietnameseText(v))
    .slice(0, 3)
    .map(({ k, v }) => `${k}: ${v}`);
  return (
    entries.join(" · ") || (vi ? "Đã lưu vào nhật ký kiểm soát" : "Recorded in immutable audit log")
  );
}

export function GovernancePage() {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const { session, switchRole } = useSession();
  const queryClient = useQueryClient();
  const consentsQuery = useConsents(session.merchantId);
  const auditQuery = useAuditEvents(session.merchantId);
  const updateConsent = useUpdateConsentMutation(session.merchantId);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");
  const rawEvents = auditQuery.data?.events ?? [];
  const displayedEvents = sortDir === "descending" ? rawEvents : [...rawEvents].reverse();

  const handleToggleConsent = async (scope: string, granted: boolean) => {
    setBanner(null);
    const label = SCOPE_TITLE[locale][scope] ?? scope;
    try {
      await updateConsent.mutateAsync({
        merchantId: session.merchantId,
        scope,
        granted,
      });
      setBanner({
        kind: "success",
        text: vi
          ? `Đã ${granted ? "bật quyền" : "thu hồi quyền"} "${label}".`
          : `${granted ? "Granted" : "Revoked"} "${label}".`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Không thể thay đổi quyền chia sẻ."
            : "Could not update sharing consent.";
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
            {vi ? "Đổi sang vai Chủ quán" : "Switch to Store Owner"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-has-icon"
            onClick={() => void handleTestCrossTenant403()}
          >
            <ShieldAlert size={13} aria-hidden="true" />
            {vi
              ? "Thử xem dữ liệu quán khác (sẽ bị chặn)"
              : "Test Cross-Tenant Read (HTTP 403)"}
          </button>
        </div>
      </div>

      {banner ? (
        <div className={`banner ${banner.kind}`} role="alert">
          <span>{banner.text.replace(/\s*—\s*/g, " · ")}</span>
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
            {vi
              ? `Lịch sử thao tác đã lưu (${auditQuery.data?.count ?? 0})`
              : `Immutable Activity Log (${auditQuery.data?.count ?? 0})`}
          </strong>
        </div>
        <div
          className="table-scroll"
          role="region"
          aria-label={vi ? "Lịch sử thao tác đã lưu" : "Immutable activity log"}
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <SortHeader
                  label={vi ? "Thời gian & Mã" : "Timestamp & Event"}
                  direction={sortDir}
                  onToggle={() =>
                    setSortDir((d) => (d === "descending" ? "ascending" : "descending"))
                  }
                />
                <th scope="col">{vi ? "Người thực hiện" : "Actor"}</th>
                <th scope="col">{vi ? "Hoạt động" : "Action"}</th>
                <th scope="col">{vi ? "Mã chứng từ" : "Record IDs"}</th>
                <th scope="col">
                  {vi ? "Tóm tắt (đã ẩn thông tin khách)" : "Summary (PII-masked)"}
                </th>
              </tr>
            </thead>
            <tbody>
              {displayedEvents.length > 0 ? (
                displayedEvents.map((ev) => {
                  const actionMeta = ACTION_LABEL[ev.action] ?? {
                    vi: ev.action,
                    en: ev.action,
                  };
                  const summaryText = summarizeAuditPayload(
                    ev.action,
                    ev.payload,
                    locale,
                    ev.source_record_ids,
                    ev.merchant_id,
                  ).replace(/\s*—\s*/g, " · ");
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
                      <td>{trActorName(ev.actor, locale)}</td>
                      <td>
                        <span className={actionMeta.isBlock ? "prio-badge prio-P0" : "meta-tag"}>
                          {vi ? actionMeta.vi : actionMeta.en}
                        </span>
                      </td>
                      <td className="mono" translate="no">
                        {ev.order_id ?? (ev.source_record_ids.join(", ") || "-")}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{ fontSize: 12.5 }}>{summaryText}</span>
                          <details style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                            <summary style={{ cursor: "pointer" }}>
                              {vi ? "Xem dữ liệu gốc" : "View raw payload"}
                            </summary>
                            <pre
                              className="code-box"
                              style={{ marginTop: 4, maxHeight: 110 }}
                              translate="no"
                            >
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
                    {vi ? "Chưa phát sinh sự kiện mới." : "No activity events recorded yet."}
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

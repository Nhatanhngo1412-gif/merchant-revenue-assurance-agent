import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Lock,
  Play,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import {
  cleanEmDash,
  trFeeResponsibilityNote,
  trGuardrailDetail,
  trGuardrailName,
  trInvestigationCopy,
  trTimelineDetail,
  trTimelineTitle,
  trToolStepSummary,
} from "../../../shared/i18n/domainLabels";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import {
  useExportEvidencePackMutation,
  useInvestigateOrderMutation,
  useOrderDetail,
} from "../hooks";
import { InvestigationPayload } from "../types";

interface InvestigationDrawerProps {
  merchantId: string;
  orderId: string | null;
  onClose: () => void;
}

function cleanDash(s: string | null | undefined): string {
  return cleanEmDash(s);
}

export function InvestigationDrawer({
  merchantId,
  orderId,
  onClose,
}: InvestigationDrawerProps) {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [question, setQuestion] = useState("");
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [activeArtifactTab, setActiveArtifactTab] = useState<"trace" | "draft">("trace");
  const [investigation, setInvestigation] = useState<InvestigationPayload | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const detailQuery = useOrderDetail(merchantId, orderId);
  const investigateMutation = useInvestigateOrderMutation(merchantId);
  const exportMutation = useExportEvidencePackMutation();

  useEffect(() => {
    setInvestigation(null);
    setFeedback(null);
    setQuestion("");
    setExpandedStep(null);
    setActiveArtifactTab("trace");
  }, [orderId, merchantId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (orderId) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute("open", "");
          }
        }
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [orderId]);

  if (!orderId) return null;

  const summary = detailQuery.data?.summary;
  const activeInvestigationCopy = investigation
    ? trInvestigationCopy(investigation, locale)
    : null;
  const claimDraft = activeInvestigationCopy?.claimDraft ?? "";

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === "function") {
      dialog.close();
    }
    onClose();
  };

  const handleRunAgent = async (createProposal: boolean) => {
    setFeedback(null);
    try {
      const res = await investigateMutation.mutateAsync({
        merchantId,
        orderId,
        question,
        createProposal,
      });
      setInvestigation(res.investigation);
      if (createProposal && res.approval) {
        setFeedback({
          kind: "success",
          text: vi
            ? `Đã gửi phiếu duyệt xử lý (${String(res.approval.approval_id ?? "")}).`
            : `Submitted approval ticket (${String(res.approval.approval_id ?? "")}).`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Không thể thực thi điều tra đơn."
            : "Could not execute order investigation.";
      setFeedback({ kind: "error", text: msg });
    }
  };

  const handleDownloadPack = async () => {
    try {
      const pack = await exportMutation.mutateAsync({ merchantId, orderId });
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `RevGuard_EvidencePack_${orderId}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setFeedback({
        kind: "success",
        text: vi
          ? `Đã tải hồ sơ chứng từ (mã kiểm chứng: ${pack.integrity_sha256.slice(0, 12)}…).`
          : `Downloaded Evidence Pack (SHA-256: ${pack.integrity_sha256.slice(0, 12)}…).`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Lỗi tải Evidence Pack."
            : "Failed to download Evidence Pack.";
      setFeedback({ kind: "error", text: msg });
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="drawer-dialog"
      aria-label={
        vi ? `Điều tra chứng từ đơn ${orderId}` : `Order evidence investigation ${orderId}`
      }
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="drawer-shell">
        <header className="drawer-header">
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="mono" style={{ fontSize: 17, fontWeight: 700 }} translate="no">
                {orderId}
              </span>
              {summary ? (
                <PriorityBadge
                  priority={summary.priority}
                  rootCauseCode={summary.root_cause_code}
                  label={vi ? summary.root_cause_name_vi : undefined}
                />
              ) : null}
            </div>
            {summary ? (
              <div className="page-meta-pills">
                <span className="meta-tag">{summary.provider_code}</span>
                <span className="meta-tag mono" translate="no">
                  {summary.buyer_masked.name} · {summary.buyer_masked.phone}
                </span>
              </div>
            ) : null}
          </div>
          <button type="button" className="btn btn-sm btn-has-icon" onClick={handleClose}>
            <X size={14} aria-hidden="true" />
            {t("drawerClose")}
          </button>
        </header>

        <div className="drawer-body">
          {detailQuery.isError ? (
            <div className="banner error">
              <span>
                {detailQuery.error instanceof ApiClientError
                  ? cleanDash(detailQuery.error.message)
                  : vi
                    ? "Không thể tải chi tiết chứng từ."
                    : "Could not load order record details."}
              </span>
            </div>
          ) : null}

          {feedback ? (
            <div className={`banner ${feedback.kind}`}>
              <span>{cleanDash(feedback.text)}</span>
            </div>
          ) : null}

          {summary ? (
            <>
              <div
                className="summary-strip"
                style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
              >
                <div className="summary-cell">
                  <span className="summary-label">{t("colExpected")}</span>
                  <span className="summary-value">
                    {formatVnd(summary.contractual_net_vnd, locale)}
                  </span>
                  <span className="summary-meta" translate="no">
                    {summary.contract_id ?? "CASH"} · {summary.expected_payout_date ?? "T+0"}
                  </span>
                </div>
                <div className="summary-cell">
                  <span className="summary-label">{t("colActual")}</span>
                  <span className="summary-value">
                    {formatVnd(summary.actual_received_vnd, locale)}
                  </span>
                  <span className="summary-meta">
                    {vi ? "Hạn chót:" : "Grace limit:"} {summary.grace_limit_date ?? "T+0"}
                  </span>
                </div>
                <div className="summary-cell">
                  <span className="summary-label">{t("colExposure")}</span>
                  <span className={`summary-value ${summary.is_exception ? "danger" : "brand"}`}>
                    {formatSignedExposureVnd(summary.open_exposure_vnd, locale)}
                  </span>
                  <span className="summary-meta">
                    {summary.requires_two_approvers
                      ? vi
                        ? "Cần 2 người duyệt"
                        : "2 approvers required"
                      : summary.is_exception
                        ? vi
                          ? "Cần 1 người duyệt"
                          : "1 approver required"
                        : vi
                          ? "Đang chờ tiền về"
                          : "Within payout SLA"}
                  </span>
                </div>
              </div>

              {summary.double_charge_breakdown ? (
                <div
                  className="rg-attention-card is-danger"
                  style={{
                    fontSize: 12.5,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <strong style={{ color: "var(--prio-p0-fg)" }}>
                    {vi
                      ? "Tách 3 khoản tiền thu trùng (Ưu tiên P0 · Bắt buộc 2 người duyệt):"
                      : "Duplicate Capture 3-Way Split (P0 Critical · Dual Approval Required):"}
                  </strong>
                  <span>
                    {vi ? "Hoàn lại khách hàng (đủ gốc):" : "Customer gross refund:"}{" "}
                    <strong className="mono">
                      {formatVnd(
                        summary.double_charge_breakdown.customer_refund_gross_vnd,
                        locale,
                      )}
                    </strong>{" "}
                    · {vi ? "Cửa hàng giữ thừa net:" : "Merchant net over-collected:"}{" "}
                    <strong className="mono">
                      {formatVnd(
                        summary.double_charge_breakdown.merchant_net_overcollected_vnd,
                        locale,
                      )}
                    </strong>{" "}
                    ·{" "}
                    {vi
                      ? `Phí cổng thu trùng đòi ${summary.double_charge_breakdown.provider_code}:`
                      : `Duplicate gateway fee (${summary.double_charge_breakdown.provider_code}):`}{" "}
                    <strong className="mono">
                      {formatVnd(
                        summary.double_charge_breakdown.duplicate_gateway_fee_vnd,
                        locale,
                      )}
                    </strong>
                  </span>
                  <span style={{ color: "var(--fg-secondary)", fontSize: 12 }}>
                    {cleanDash(
                      trFeeResponsibilityNote(
                        summary.double_charge_breakdown.fee_responsibility_note_vi,
                        summary.double_charge_breakdown.fee_responsibility_note_en,
                        locale,
                      ),
                    )}
                  </span>
                </div>
              ) : null}

              {detailQuery.data?.money_timeline ? (
                <div
                  className="flow-stepper"
                  aria-label={vi ? "Dòng tiền 5 chặng" : "5-stage order-to-cash timeline"}
                >
                  {detailQuery.data.money_timeline.map((st) => (
                    <div key={st.step} className="flow-row">
                      <div className="flow-row-left">
                        <span
                          className={`flow-dot flow-dot--${st.status || "ok"}`}
                          translate="no"
                        >
                          {st.step}
                        </span>
                        <strong className="flow-title">
                          {trTimelineTitle(st.title, locale)}
                        </strong>
                      </div>
                      <span className="flow-detail">{trTimelineDetail(st.detail, locale)}</span>
                      <span className="flow-amount mono tabular">
                        {formatVnd(st.amount_vnd, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="section-block">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <label htmlFor="drawer-agent-question" className="section-title">
                    <ShieldCheck size={15} color="var(--brand-primary)" aria-hidden="true" />
                    {vi ? "Trợ lý AI tra cứu chứng từ" : "AI Record Inspector (8 Read-Only Tools)"}
                  </label>

                  {investigation ? (
                    <span
                      className={`prio-badge ${investigation.ai_mode === "live_tool_calling" ? "prio-P4" : "prio-P3"}`}
                    >
                      {investigation.ai_mode === "live_tool_calling"
                        ? `${vi ? "AI trực tiếp" : "Live AI"} · ${investigation.llm_metadata.model}`
                        : vi
                          ? "Chế độ nội bộ"
                          : "Built-in mode"}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    id="drawer-agent-question"
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 200 }}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={
                      vi
                        ? "Đặt câu hỏi thêm cho trợ lý AI (nếu cần)…"
                        : "Optional follow-up question for the AI agent…"
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-has-icon"
                    disabled={investigateMutation.isPending}
                    onClick={() => void handleRunAgent(false)}
                  >
                    <Play size={13} aria-hidden="true" />
                    {investigateMutation.isPending ? t("drawerRunning") : t("drawerRunAgent")}
                  </button>
                </div>

                {investigateMutation.isPending ? (
                  <div className="rg-analyzing-card" role="status">
                    <div className="rg-typing-header">
                      <span className="rg-thinking-dot" aria-hidden="true" />
                      <span>
                        {vi
                          ? `Đang chạy 8 công cụ đọc chứng từ & 6 chốt kiểm soát cho đơn ${orderId}…`
                          : `Running 8 read-only tools & 6 safety guardrails for ${orderId}…`}
                      </span>
                    </div>
                    <div className="rg-analyzing-steps">
                      <span>
                        {vi ? "1. Ẩn PII & khóa 1 cửa hàng" : "1. Mask PII & lock store scope"}
                      </span>
                      <span>
                        {vi
                          ? "· 2. Tra hợp đồng, thanh toán, sao kê"
                          : "· 2. Query contract, payments & bank"}
                      </span>
                      <span>
                        {vi
                          ? "· 3. Hậu kiểm số tiền VND & mã chứng từ"
                          : "· 3. Verify VND figures & citations"}
                      </span>
                    </div>
                  </div>
                ) : null}

                {investigation ? (
                  <>
                    {investigation.llm_metadata.fallback_reason ? (
                      <div className="banner error">
                        <span>
                          {vi
                            ? `Kết nối AI tạm gián đoạn (${investigation.llm_metadata.fallback_reason}). Hệ thống tự chuyển sang chế độ nội bộ để không ngắt quãng.`
                            : `External AI unavailable (${investigation.llm_metadata.fallback_reason}). Switched to built-in inspection automatically.`}
                        </span>
                      </div>
                    ) : null}

                    <div
                      style={{
                        padding: 12,
                        background: "var(--bg-subtle)",
                        borderRadius: "var(--radius-sm)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      {(() => {
                        const invCopy = trInvestigationCopy(investigation, locale);
                        return (
                          <>
                            <strong>{invCopy.summary}</strong>
                            <div style={{ fontSize: 12.5 }}>
                              <strong>{vi ? "Xử lý:" : "Action:"}</strong> {invCopy.action}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: "var(--brand-primary)",
                                fontWeight: 500,
                              }}
                            >
                              {invCopy.approvalNote}
                            </div>
                          </>
                        );
                      })()}

                      {investigation.double_charge_breakdown ? (
                        <div
                          className="rg-attention-box is-danger"
                          style={{ marginTop: 4, fontSize: 12 }}
                        >
                          <strong style={{ color: "var(--prio-p0-fg)" }}>
                            {vi
                              ? "CHÚ Ý · Tách rõ hoàn tiền giao dịch trừ trùng (Double Charge):"
                              : "ATTENTION · Duplicate Capture Refund Split:"}
                          </strong>
                          <div style={{ marginTop: 3 }}>
                            {vi ? "Hoàn đủ cho khách:" : "Customer refund:"}{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown.customer_refund_gross_vnd,
                                locale,
                              )}
                            </strong>{" "}
                            · {vi ? "Net shop giữ thừa:" : "Store net over-collected:"}{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown
                                  .merchant_net_overcollected_vnd,
                                locale,
                              )}
                            </strong>{" "}
                            ·{" "}
                            {vi
                              ? `Phí cổng lần trừ trùng (đòi ${investigation.double_charge_breakdown.provider_code}):`
                              : `Duplicate gateway fee (${investigation.double_charge_breakdown.provider_code}):`}{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown.duplicate_gateway_fee_vnd,
                                locale,
                              )}
                            </strong>
                          </div>
                          <div style={{ color: "var(--fg-secondary)", marginTop: 2 }}>
                            {cleanDash(
                              trFeeResponsibilityNote(
                                investigation.double_charge_breakdown.fee_responsibility_note_vi,
                                investigation.double_charge_breakdown.fee_responsibility_note_en,
                                locale,
                              ),
                            )}
                          </div>
                        </div>
                      ) : null}

                      {investigation.unclear_match_decision?.selected_statement_line_id ? (
                        <div
                          style={{
                            marginTop: 4,
                            padding: "8px 10px",
                            borderRadius: 6,
                            border: "1px solid var(--brand-primary)",
                            background: "var(--bg-surface)",
                            fontSize: 12,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <strong>
                              {vi ? "Đề xuất khớp mờ (Unclear Match):" : "Proposed Unclear Match:"}{" "}
                              <code translate="no">
                                {investigation.unclear_match_decision.selected_statement_line_id}
                              </code>
                            </strong>
                            <span className="meta-tag">
                              {vi ? "Tin cậy" : "Confidence"}{" "}
                              {Math.round(investigation.unclear_match_decision.confidence * 100)}% ·{" "}
                              {vi ? "Chờ con người xác nhận" : "Human review required"}
                            </span>
                          </div>
                          <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                            <li>
                              {vi
                                ? cleanDash(investigation.unclear_match_decision.evidence_amount_vi)
                                : cleanDash(
                                    investigation.unclear_match_decision.evidence_amount_en ||
                                      `Bank transfer amount ${formatVnd(
                                        investigation.unclear_match_decision.candidate_amount_vnd,
                                        "en",
                                      )} matches the order value.`,
                                  )}
                            </li>
                            <li>
                              {vi
                                ? cleanDash(investigation.unclear_match_decision.evidence_time_vi)
                                : cleanDash(
                                    investigation.unclear_match_decision.evidence_time_en ||
                                      `Booking date ${investigation.unclear_match_decision.candidate_booking_date} matches the order timeline.`,
                                  )}
                            </li>
                            <li>
                              {vi
                                ? cleanDash(investigation.unclear_match_decision.evidence_sender_vi)
                                : cleanDash(
                                    investigation.unclear_match_decision.evidence_sender_en ||
                                      `Masked sender ${investigation.unclear_match_decision.candidate_sender_masked} matches the bank statement.`,
                                  )}
                            </li>
                          </ul>
                        </div>
                      ) : null}

                      {investigation.second_opinion &&
                      investigation.second_opinion.escalate_to_human ? (
                        <div
                          style={{
                            marginTop: 4,
                            padding: "6px 10px",
                            borderRadius: 6,
                            border: "1px solid var(--prio-p1-fg)",
                            background: "var(--bg-surface)",
                            fontSize: 12,
                          }}
                        >
                          <strong style={{ color: "var(--prio-p1-fg)" }}>
                            {vi
                              ? "Đối chiếu chéo phát hiện khác biệt · Chuyển người kiểm tra:"
                              : "Cross-check disagreement · Escalated for human review:"}
                          </strong>{" "}
                          {vi ? "Sổ chuẩn:" : "Core rule:"}{" "}
                          <code>{investigation.second_opinion.python_root_cause}</code> vs. AI:{" "}
                          <code>{investigation.second_opinion.ai_proposed_root_cause}</code> ·{" "}
                          {cleanDash(
                            vi
                              ? investigation.second_opinion.disagreement_reason_vi
                              : investigation.second_opinion.disagreement_reason_en ||
                                  "Core rule and AI opinion differ; a human reviewer must confirm before posting.",
                          )}
                        </div>
                      ) : null}

                      {investigation.guardrail_checks &&
                      investigation.guardrail_checks.some((g) => g.status === "intervened") ? (
                        <div className="guardrail-pills" style={{ marginTop: 4 }}>
                          {investigation.guardrail_checks
                            .filter((g) => g.status === "intervened")
                            .map((g) => (
                              <span
                                key={g.id}
                                className="guardrail-pill rg-guardrail-alert-pill"
                                title={trGuardrailDetail(g.id, g.detail_vi, g.detail_en, locale)}
                              >
                                <ShieldCheck size={12} aria-hidden="true" />
                                {g.id}: {trGuardrailName(g.id, g.name_vi, locale)}
                              </span>
                            ))}
                        </div>
                      ) : null}

                      <details style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                          {vi ? "Chi tiết đối chiếu chứng từ" : "Detailed record evidence"}
                        </summary>
                        <p style={{ margin: "6px 0 0" }}>
                          {activeInvestigationCopy?.explanation}
                        </p>
                      </details>

                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", paddingTop: 2 }}>
                        {investigation.cited_evidence_ids.map((cid) => (
                          <code
                            key={cid}
                            translate="no"
                            style={{
                              padding: "1px 6px",
                              background: "var(--bg-surface)",
                              border: "1px solid var(--border-subtle)",
                              borderRadius: 4,
                              fontSize: 11,
                            }}
                          >
                            {cid}
                          </code>
                        ))}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        className="seg-tabs"
                        role="tablist"
                        aria-label={vi ? "Kết quả điều tra Agent" : "Agent investigation artifacts"}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeArtifactTab === "trace"}
                          className={`seg-tab${activeArtifactTab === "trace" ? " is-active" : ""}`}
                          onClick={() => setActiveArtifactTab("trace")}
                        >
                          {vi
                            ? `Hồ sơ đã tra (${investigation.tool_trace.length})`
                            : `Tool Trace (${investigation.tool_trace.length})`}
                        </button>
                        {claimDraft ? (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={activeArtifactTab === "draft"}
                            className={`seg-tab${activeArtifactTab === "draft" ? " is-active" : ""}`}
                            onClick={() => setActiveArtifactTab("draft")}
                          >
                            {vi ? "Thư gửi đối tác" : "Partner Claim Draft"}
                          </button>
                        ) : null}
                      </div>

                      {activeArtifactTab === "draft" && claimDraft ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-has-icon"
                          onClick={() => {
                            void navigator.clipboard?.writeText(claimDraft);
                            setFeedback({
                              kind: "success",
                              text: vi ? "Đã sao chép biên bản." : "Copied claim draft.",
                            });
                          }}
                        >
                          <Copy size={12} aria-hidden="true" />
                          {vi ? "Sao chép" : "Copy"}
                        </button>
                      ) : null}
                    </div>

                    {activeArtifactTab === "draft" && claimDraft ? (
                      <pre className="code-box">{claimDraft}</pre>
                    ) : (
                      <div className="trace-list">
                        {investigation.tool_trace.map((step) => {
                          const isOpen = expandedStep === step.step;
                          return (
                            <div key={step.step} className="trace-item">
                              <button
                                type="button"
                                className="trace-summary-btn"
                                aria-expanded={isOpen}
                                onClick={() => setExpandedStep(isOpen ? null : step.step)}
                              >
                                <span
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 7,
                                    minWidth: 0,
                                  }}
                                >
                                  {isOpen ? (
                                    <ChevronDown size={14} aria-hidden="true" />
                                  ) : (
                                    <ChevronRight size={14} aria-hidden="true" />
                                  )}
                                  <code translate="no" style={{ fontWeight: 600 }}>
                                    #{step.step} {step.tool_name}
                                  </code>
                                  <span
                                    style={{
                                      color: "var(--fg-secondary)",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {trToolStepSummary(
                                      step.tool_name,
                                      step.summary,
                                      step.cited_records,
                                      locale,
                                    )}
                                  </span>
                                </span>
                                <span
                                  className="mono"
                                  style={{
                                    fontSize: 11,
                                    color: "var(--brand-primary)",
                                    flexShrink: 0,
                                  }}
                                  translate="no"
                                >
                                  {step.duration_ms}ms
                                </span>
                              </button>
                              {isOpen ? (
                                <div style={{ padding: "0 12px 10px" }}>
                                  <pre className="code-box" style={{ maxHeight: 180 }} translate="no">
                                    {JSON.stringify(
                                      {
                                        arguments: step.arguments,
                                        cited_records: step.cited_records,
                                        output: step.output_preview,
                                      },
                                      null,
                                      2,
                                    )}
                                  </pre>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        {summary ? (
          <footer className="drawer-footer">
            {!summary.is_exception ? (
              <button type="button" className="btn btn-has-icon" disabled>
                <Lock size={14} aria-hidden="true" />
                {t("drawerNoActionLocked")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={investigateMutation.isPending}
                onClick={() => void handleRunAgent(true)}
              >
                {t("drawerCreateProposal")}
              </button>
            )}

            <button
              type="button"
              className="btn btn-has-icon"
              disabled={exportMutation.isPending}
              onClick={() => void handleDownloadPack()}
            >
              <Download size={14} aria-hidden="true" />
              {t("drawerExportPack")}
            </button>
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}

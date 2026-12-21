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

export function InvestigationDrawer({
  merchantId,
  orderId,
  onClose,
}: InvestigationDrawerProps) {
  const { locale, t } = useI18n();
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
          text: `Đã gửi phiếu duyệt xử lý (${String(res.approval.approval_id ?? "")}).`,
        });
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Không thể thực thi điều tra đơn.";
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
        text: `Đã tải hồ sơ chứng từ (mã kiểm chứng: ${pack.integrity_sha256.slice(0, 12)}…).`,
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Lỗi tải Evidence Pack.";
      setFeedback({ kind: "error", text: msg });
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="drawer-dialog"
      aria-label={`Điều tra chứng từ đơn ${orderId}`}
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
                  label={summary.root_cause_name_vi}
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
                  ? detailQuery.error.message
                  : "Không thể tải chi tiết chứng từ."}
              </span>
            </div>
          ) : null}

          {feedback ? (
            <div className={`banner ${feedback.kind}`}>
              <span>{feedback.text}</span>
            </div>
          ) : null}

          {summary ? (
            <>
              <div className="summary-strip" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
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
                    Hạn chót: {summary.grace_limit_date ?? "T+0"}
                  </span>
                </div>
                <div className="summary-cell">
                  <span className="summary-label">{t("colExposure")}</span>
                  <span className={`summary-value ${summary.is_exception ? "danger" : "brand"}`}>
                    {formatSignedExposureVnd(summary.open_exposure_vnd, locale)}
                  </span>
                  <span className="summary-meta">
                    {summary.requires_two_approvers
                      ? "Cần 2 người duyệt"
                      : summary.is_exception
                        ? "Cần 1 người duyệt"
                        : "Đang chờ tiền về"}
                  </span>
                </div>
              </div>

              {summary.double_charge_breakdown ? (
                <div
                  className="rg-attention-card"
                  style={{
                    marginTop: 2,
                    padding: "10px 12px",
                    borderRadius: 10,
                    fontSize: 12.5,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <strong style={{ color: "var(--prio-p0-fg)" }}>
                    ⚠ Tách rõ 3 khoản tiền thu trùng (Tiền khách hàng ưu tiên P0 · Bắt buộc 2 người duyệt):
                  </strong>
                  <span>
                    • Hoàn lại khách hàng (bắt buộc đủ gốc):{" "}
                    <strong className="mono">
                      {formatVnd(summary.double_charge_breakdown.customer_refund_gross_vnd, locale)}
                    </strong>{" "}
                    · Cửa hàng đang giữ thừa net:{" "}
                    <strong className="mono">
                      {formatVnd(summary.double_charge_breakdown.merchant_net_overcollected_vnd, locale)}
                    </strong>{" "}
                    · Phí cổng thu trùng cần đòi {summary.double_charge_breakdown.provider_code}:{" "}
                    <strong className="mono">
                      {formatVnd(summary.double_charge_breakdown.duplicate_gateway_fee_vnd, locale)}
                    </strong>
                  </span>
                  <span style={{ color: "var(--fg-secondary)", fontSize: 12 }}>
                    {summary.double_charge_breakdown.fee_responsibility_note_vi}
                  </span>
                </div>
              ) : null}

              {detailQuery.data?.money_timeline ? (
                <div className="flow-stepper" aria-label="Dòng tiền 5 chặng">
                  {detailQuery.data.money_timeline.map((st) => (
                    <div key={st.step} className="flow-row">
                      <div className="flow-row-left">
                        <span
                          className={`flow-dot flow-dot--${st.status || "ok"}`}
                          translate="no"
                        >
                          {st.step}
                        </span>
                        <strong className="flow-title">{st.title}</strong>
                      </div>
                      <span className="flow-detail">{st.detail}</span>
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
                  <h3 className="section-title">
                    <ShieldCheck size={15} color="var(--brand-primary)" aria-hidden="true" />
                    Trợ lý AI tra cứu chứng từ
                  </h3>

                {investigation ? (
                    <span
                      className={`prio-badge ${investigation.ai_mode === "live_tool_calling" ? "prio-P4" : "prio-P3"}`}
                    >
                      {investigation.ai_mode === "live_tool_calling"
                        ? `AI trực tiếp · ${investigation.llm_metadata.model}`
                        : "Chế độ nội bộ"}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 200 }}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Đặt câu hỏi thêm cho trợ lý AI (nếu cần)…"
                    aria-label="Đặt câu hỏi thêm cho trợ lý AI"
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
                      <span className="rg-typing-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>
                        Đang chạy 8 công cụ đọc chứng từ & 6 chốt kiểm soát cho đơn {orderId}…
                      </span>
                    </div>
                    <div className="rg-shimmer-track" aria-hidden="true">
                      <div className="rg-shimmer-bar" />
                    </div>
                    <div className="rg-analyzing-steps">
                      <span>1. Ẩn PII & khóa 1 cửa hàng</span>
                      <span>→ 2. Tra hợp đồng, thanh toán, sao kê</span>
                      <span>→ 3. Hậu kiểm số tiền VND & mã chứng từ</span>
                    </div>
                  </div>
                ) : null}

                {investigation ? (
                  <>
                    {investigation.llm_metadata.fallback_reason ? (
                      <div className="banner error">
                        <span>
                          Kết nối AI tạm gián đoạn ({investigation.llm_metadata.fallback_reason}) —
                          hệ thống tự chuyển sang chế độ nội bộ để không ngắt quãng.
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
                      <strong>{investigation.summary_vi}</strong>
                      <div style={{ fontSize: 12.5 }}>
                        <strong>Xử lý:</strong> {investigation.recommended_action_vi}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--brand-primary)", fontWeight: 500 }}>
                        {investigation.approval_note_vi}
                      </div>

                      {investigation.double_charge_breakdown ? (
                        <div className="rg-attention-box is-danger" style={{ marginTop: 4, fontSize: 12 }}>
                          <strong style={{ color: "var(--prio-p0-fg)" }}>
                            CHÚ Ý · Tách rõ hoàn tiền giao dịch trừ trùng (Double Charge):
                          </strong>
                          <div style={{ marginTop: 3 }}>
                            Hoàn đủ cho khách:{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown.customer_refund_gross_vnd,
                              )}
                            </strong>{" "}
                            · Net shop giữ thừa:{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown
                                  .merchant_net_overcollected_vnd,
                              )}
                            </strong>{" "}
                            · Phí cổng lần trừ trùng (đòi{" "}
                            {investigation.double_charge_breakdown.provider_code}):{" "}
                            <strong className="mono">
                              {formatVnd(
                                investigation.double_charge_breakdown.duplicate_gateway_fee_vnd,
                              )}
                            </strong>
                          </div>
                          <div style={{ color: "var(--fg-secondary)", marginTop: 2 }}>
                            {investigation.double_charge_breakdown.fee_responsibility_note_vi}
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
                              Đề xuất khớp mờ (Unclear Match):{" "}
                              <code translate="no">
                                {investigation.unclear_match_decision.selected_statement_line_id}
                              </code>
                            </strong>
                            <span className="meta-tag">
                              Tin cậy{" "}
                              {Math.round(investigation.unclear_match_decision.confidence * 100)}% ·
                              Chờ con người xác nhận
                            </span>
                          </div>
                          <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                            <li>{investigation.unclear_match_decision.evidence_amount_vi}</li>
                            <li>{investigation.unclear_match_decision.evidence_time_vi}</li>
                            <li>{investigation.unclear_match_decision.evidence_sender_vi}</li>
                          </ul>
                        </div>
                      ) : null}

                      {investigation.second_opinion ? (
                        <div
                          style={{
                            marginTop: 4,
                            padding: "6px 10px",
                            borderRadius: 6,
                            border: investigation.second_opinion.escalate_to_human
                              ? "1px solid var(--prio-p1-fg)"
                              : "1px solid var(--border-subtle)",
                            background: "var(--bg-surface)",
                            fontSize: 12,
                          }}
                        >
                          {investigation.second_opinion.escalate_to_human ? (
                            <>
                              <strong style={{ color: "var(--prio-p1-fg)" }}>
                                Ý kiến thứ hai AI không đồng ý Python — Chuyển người xử lý
                                (Escalated):
                              </strong>{" "}
                              Python: <code>{investigation.second_opinion.python_root_cause}</code>{" "}
                              vs. AI:{" "}
                              <code>{investigation.second_opinion.ai_proposed_root_cause}</code> —{" "}
                              {investigation.second_opinion.disagreement_reason_vi}
                            </>
                          ) : investigation.second_opinion.opinion_status === "NOT_EVALUATED" ||
                            investigation.second_opinion.agrees_with_python === null ? (
                            <span style={{ color: "var(--fg-muted)" }}>
                              <strong>Ý kiến thứ hai (Second Opinion):</strong>{" "}
                              {investigation.second_opinion.disagreement_reason_vi ||
                                "Chưa có ý kiến AI độc lập (đang chạy chế độ nội bộ Python)."}
                            </span>
                          ) : (
                            <span style={{ color: "var(--fg-secondary)" }}>
                              <strong>Ý kiến thứ hai (Second Opinion):</strong> AI đồng thuận với
                              Python Engine (<code>{investigation.second_opinion.python_root_cause}</code>
                              ).
                            </span>
                          )}
                        </div>
                      ) : null}

                      {investigation.guardrail_checks &&
                      investigation.guardrail_checks.length > 0 ? (
                        <div className="guardrail-pills" style={{ marginTop: 4 }}>
                          {investigation.guardrail_checks.map((g) => (
                            <span
                              key={g.id}
                              className={`guardrail-pill${g.status === "intervened" ? " rg-guardrail-alert-pill" : ""}`}
                              title={g.detail_vi}
                            >
                              <ShieldCheck size={12} aria-hidden="true" />
                              {g.id}: {g.name_vi} ·{" "}
                              {g.status === "intervened" ? "Đã bắt lỗi AI" : "Đạt"}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <details style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                          Chi tiết đối chiếu chứng từ
                        </summary>
                        <p style={{ margin: "6px 0 0" }}>{investigation.explanation_vi}</p>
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
                      <div className="seg-tabs" role="tablist" aria-label="Kết quả điều tra Agent">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeArtifactTab === "trace"}
                          className={`seg-tab${activeArtifactTab === "trace" ? " is-active" : ""}`}
                          onClick={() => setActiveArtifactTab("trace")}
                        >
                          Hồ sơ đã tra ({investigation.tool_trace.length})
                        </button>
                        {investigation.claim_draft_vi ? (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={activeArtifactTab === "draft"}
                            className={`seg-tab${activeArtifactTab === "draft" ? " is-active" : ""}`}
                            onClick={() => setActiveArtifactTab("draft")}
                          >
                            Thư gửi đối tác
                          </button>
                        ) : null}
                      </div>

                      {activeArtifactTab === "draft" && investigation.claim_draft_vi ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-has-icon"
                          onClick={() => {
                            void navigator.clipboard?.writeText(investigation.claim_draft_vi);
                            setFeedback({
                              kind: "success",
                              text: "Đã sao chép biên bản.",
                            });
                          }}
                        >
                          <Copy size={12} aria-hidden="true" />
                          Sao chép
                        </button>
                      ) : null}
                    </div>

                    {activeArtifactTab === "draft" && investigation.claim_draft_vi ? (
                      <pre className="code-box">{investigation.claim_draft_vi}</pre>
                    ) : (
                      <div className="trace-list">
                        {investigation.tool_trace.map((step) => {
                          const isOpen = expandedStep === step.step;
                          return (
                            <div key={step.step} className="trace-item">
                              <button
                                type="button"
                                className="trace-summary-btn"
                                onClick={() => setExpandedStep(isOpen ? null : step.step)}
                              >
                                <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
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
                                    {step.summary}
                                  </span>
                                </span>
                                <span
                                  className="mono"
                                  style={{ fontSize: 11, color: "var(--brand-primary)", flexShrink: 0 }}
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

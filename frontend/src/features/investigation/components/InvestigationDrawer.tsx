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
  const [expandedStep, setExpandedStep] = useState<number | null>(1);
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
    setExpandedStep(1);
  }, [orderId, merchantId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (orderId) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [orderId]);

  if (!orderId) return null;

  const summary = detailQuery.data?.summary;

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
          text: `Đã tạo hồ sơ phê duyệt Maker-Checker (${String(res.approval.approval_id ?? "")}).`,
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
        text: `Đã xuất Evidence Pack SHA-256: ${pack.integrity_sha256.slice(0, 16)}…`,
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Lỗi tải Evidence Pack.";
      setFeedback({ kind: "error", text: msg });
    }
  };

  return (
    <dialog
      ref={dialogRef}
      open={Boolean(orderId)}
      className="drawer-dialog"
      aria-label={`Điều tra chứng từ đơn ${orderId}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-shell">
        <header className="drawer-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="mono" style={{ fontSize: 17, fontWeight: 700 }} translate="no">
                {orderId}
              </span>
              {summary ? (
                <PriorityBadge priority={summary.priority} label={summary.root_cause_name_vi} />
              ) : null}
            </div>
            {summary ? (
              <p className="page-subtitle" style={{ marginTop: 4 }}>
                {summary.merchant_name} (<span translate="no">{summary.merchant_id}</span>) ·{" "}
                {summary.provider_code} · PII Nghị định 13:{" "}
                <span className="mono" translate="no">
                  {summary.buyer_masked.name} ({summary.buyer_masked.phone})
                </span>
              </p>
            ) : null}
          </div>
          <button type="button" className="btn btn-sm btn-has-icon" onClick={onClose}>
            <X size={15} aria-hidden="true" />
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
              <div className="summary-strip" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                <div className="summary-cell">
                  <span className="summary-label">{t("colExpected")}</span>
                  <span className="summary-value">
                    {formatVnd(summary.contractual_net_vnd, locale)}
                  </span>
                  <span className="summary-meta" translate="no">
                    {summary.contract_id ?? "CASH-DIRECT"} · Hạn{" "}
                    {summary.expected_payout_date ?? "T+0"}
                  </span>
                </div>
                <div className="summary-cell">
                  <span className="summary-label">{t("colActual")}</span>
                  <span className="summary-value">
                    {formatVnd(summary.actual_received_vnd, locale)}
                  </span>
                  <span className="summary-meta">
                    Ân hạn: {summary.grace_limit_date ?? "T+0"}
                  </span>
                </div>
                <div className="summary-cell">
                  <span className="summary-label">{t("colExposure")}</span>
                  <span
                    className={`summary-value ${summary.is_exception ? "danger" : "brand"}`}
                  >
                    {formatSignedExposureVnd(summary.open_exposure_vnd, locale)}
                  </span>
                  <span className="summary-meta">
                    {summary.requires_two_approvers
                      ? "Maker-Checker 2 cấp"
                      : summary.is_exception
                        ? "Duyệt 1 cấp"
                        : "NO ACTION / WAIT"}
                  </span>
                </div>
              </div>

              {detailQuery.data?.money_timeline ? (
                <div>
                  <h3 className="section-title" style={{ marginBottom: 8 }}>
                    Dòng tiền 5 chặng (Order-to-Cash Evidence)
                  </h3>
                  <div className="timeline-list">
                    {detailQuery.data.money_timeline.map((st) => (
                      <div key={st.step} className="timeline-step">
                        <strong style={{ fontSize: 12 }}>
                          {st.step}. {st.title}
                        </strong>
                        <span className="mono tabular" style={{ fontWeight: 600 }}>
                          {formatVnd(st.amount_vnd, locale)}
                        </span>
                        <span style={{ color: "var(--fg-muted)" }}>{st.detail}</span>
                      </div>
                    ))}
                  </div>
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
                    <ShieldCheck size={16} color="var(--brand-primary)" aria-hidden="true" />
                    AI Agent Tool-Calling (8 Read-Only Tools · 0 Write Tools)
                  </h3>
                  {investigation ? (
                    <span
                      className={`prio-badge ${investigation.ai_mode === "live_tool_calling" ? "prio-P4" : "prio-P3"}`}
                      translate="no"
                    >
                      {investigation.ai_mode === "live_tool_calling"
                        ? `LIVE TOOL-CALL · ${investigation.llm_metadata.model} · ${investigation.llm_metadata.total_latency_ms}ms`
                        : "DETERMINISTIC 8-TOOL ENGINE"}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 220 }}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Câu hỏi phụ cho Agent (ví dụ: Vì sao cần 2 người duyệt? Soạn biên bản đối soát)…"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-has-icon"
                    disabled={investigateMutation.isPending}
                    onClick={() => void handleRunAgent(false)}
                  >
                    <Play size={14} aria-hidden="true" />
                    {investigateMutation.isPending ? t("drawerRunning") : t("drawerRunAgent")}
                  </button>
                </div>

                {investigation ? (
                  <>
                    {investigation.llm_metadata.fallback_reason ? (
                      <div className="banner error">
                        <span>
                          API tùy chỉnh lỗi ({investigation.llm_metadata.fallback_reason}) — đã tự
                          động chuyển sang Deterministic Engine an toàn.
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
                        gap: 8,
                      }}
                    >
                      <strong>{investigation.summary_vi}</strong>
                      <p style={{ margin: 0, color: "var(--fg-secondary)" }}>
                        {investigation.explanation_vi}
                      </p>
                      <p style={{ margin: 0, fontSize: 13 }}>
                        <strong>Đề xuất xử lý:</strong> {investigation.recommended_action_vi}
                      </p>
                      <p style={{ margin: 0, fontSize: 12.5, color: "var(--brand-primary)" }}>
                        <strong>Kiểm soát phê duyệt:</strong> {investigation.approval_note_vi}
                      </p>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {investigation.cited_evidence_ids.map((cid) => (
                          <code
                            key={cid}
                            translate="no"
                            style={{
                              padding: "2px 6px",
                              background: "var(--bg-surface)",
                              border: "1px solid var(--border-subtle)",
                              borderRadius: 4,
                              fontSize: 11.5,
                            }}
                          >
                            {cid}
                          </code>
                        ))}
                      </div>
                    </div>

                    {investigation.claim_draft_vi ? (
                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 6,
                          }}
                        >
                          <span className="field-label">
                            Bản nháp biên bản đối soát / hạch toán
                          </span>
                          <button
                            type="button"
                            className="btn btn-chip btn-has-icon"
                            onClick={() => {
                              void navigator.clipboard?.writeText(investigation.claim_draft_vi);
                              setFeedback({
                                kind: "success",
                                text: "Đã sao chép bản nháp biên bản vào clipboard.",
                              });
                            }}
                          >
                            <Copy size={12} aria-hidden="true" />
                            Sao chép
                          </button>
                        </div>
                        <pre className="code-box">{investigation.claim_draft_vi}</pre>
                      </div>
                    ) : null}

                    <div>
                      <span className="field-label" style={{ display: "block", marginBottom: 6 }}>
                        Nhật ký Vết Gọi Công cụ Chỉ đọc ({investigation.tool_trace.length} bước
                        tool_calls)
                      </span>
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
                                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  {isOpen ? (
                                    <ChevronDown size={14} aria-hidden="true" />
                                  ) : (
                                    <ChevronRight size={14} aria-hidden="true" />
                                  )}
                                  <code translate="no" style={{ fontWeight: 600 }}>
                                    #{step.step} {step.tool_name}
                                  </code>
                                  <span style={{ color: "var(--fg-secondary)" }}>
                                    {step.summary}
                                  </span>
                                </span>
                                <span
                                  className="mono"
                                  style={{ fontSize: 11.5, color: "var(--brand-primary)" }}
                                  translate="no"
                                >
                                  {step.mode} · {step.duration_ms}ms
                                </span>
                              </button>
                              {isOpen ? (
                                <div style={{ padding: "0 12px 12px" }}>
                                  <pre className="code-box" translate="no">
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
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--fg-muted)" }}>
                    Bấm <strong>{t("drawerRunAgent")}</strong> để Agent thực thi vòng lặp gọi 8 công
                    cụ đọc chứng từ, kiểm chứng 0% LLM Math và sinh kết luận đối soát.
                  </p>
                )}
              </div>
            </>
          ) : null}
        </div>

        <footer className="drawer-footer">
          {summary && !summary.is_exception ? (
            <button type="button" className="btn btn-has-icon" disabled>
              <Lock size={14} aria-hidden="true" />
              {t("drawerNoActionLocked")}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!summary || investigateMutation.isPending}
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
      </div>
    </dialog>
  );
}

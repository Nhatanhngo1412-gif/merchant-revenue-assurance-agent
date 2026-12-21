import { AlertTriangle, Bot, MessageCircleQuestion, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { useChannelAdvisoryMutation } from "../hooks";
import { ChannelAdvisoryResponse, WorkspaceResponse } from "../types";

export type InsightsTab = "vpbank" | "channels" | "nonsales";

function ProviderDetails({ rows }: { rows: WorkspaceResponse["channels_6"][number]["provider_metrics"] }) {
  if (!rows?.length) return null;
  return (
    <details style={{ marginTop: 6, whiteSpace: "normal", fontSize: 12 }}>
      <summary style={{ cursor: "pointer" }}>Hiệu suất từng nhà cung cấp ({rows.length})</summary>
      {rows.map((row) => (
        <div key={row.provider_code} style={{ minWidth: 220, marginTop: 5 }}>
          <strong>{row.provider_code}</strong> · {row.orders} đơn · phí {row.effective_fee_pct}%
          <br />Khớp {row.match_rate_pct}% · {row.avg_settlement_days === null ? "Chưa về" : `${row.avg_settlement_days} ngày`}
          <br />Lệch {formatVnd(row.leakage_vnd, "vi")}
        </div>
      ))}
    </details>
  );
}

interface MerchantInsightsPanelProps {
  workspace: WorkspaceResponse;
  activeTab: InsightsTab;
  onChangeTab: (tab: InsightsTab) => void;
  locale: "vi" | "en";
}

export function MerchantInsightsPanel({
  workspace,
  activeTab,
  onChangeTab,
  locale,
}: MerchantInsightsPanelProps) {
  const nonSalesLines = workspace.non_sales_lines ?? [];
  const periodAdjustments = workspace.period_adjustments ?? [];
  const merchantId = workspace.merchant.merchant_id;

  const advisoryMutation = useChannelAdvisoryMutation(merchantId);
  const [advisory, setAdvisory] = useState<ChannelAdvisoryResponse | null>(null);
  const [focusQuestion, setFocusQuestion] = useState("");
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);

  useEffect(() => {
    setAdvisory(null);
    setAdvisoryError(null);
  }, [merchantId]);

  const handleRunAdvisory = async () => {
    setAdvisoryError(null);
    try {
      const res = await advisoryMutation.mutateAsync({
        merchantId,
        focusQuestion,
      });
      setAdvisory(res);
    } catch (err) {
      setAdvisoryError(
        err instanceof ApiClientError
          ? err.message
          : "Chưa gọi được phân tích tư vấn kênh cho cửa hàng này.",
      );
    }
  };

  const openRightChatDock = (question?: string) => {
    window.dispatchEvent(new CustomEvent("revguard:open-assistant", { detail: { question } }));
  };

  return (
    <section
      className="ledger-sheet"
      aria-label="Gợi ý dịch vụ VPBank, kênh bán và giao dịch ngoài bán hàng"
    >
      <div className="ledger-toolbar">
        <div className="seg-tabs" role="tablist" aria-label="Chế độ xem phân tích và tư vấn">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "vpbank"}
            className={`seg-tab${activeTab === "vpbank" ? " is-active" : ""}`}
            onClick={() => onChangeTab("vpbank")}
          >
            Gợi ý dịch vụ VPBank ({workspace.vpbank_fit.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "channels"}
            className={`seg-tab${activeTab === "channels" ? " is-active" : ""}`}
            onClick={() => onChangeTab("channels")}
          >
            Theo 6 kênh bán ({workspace.channels_6.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "nonsales"}
            className={`seg-tab${activeTab === "nonsales" ? " is-active" : ""}`}
            onClick={() => onChangeTab("nonsales")}
          >
            Ngoài bán hàng & Điều chỉnh kỳ ({nonSalesLines.length + periodAdjustments.length})
          </button>
        </div>
        <span className="meta-tag">{workspace.merchant.merchant_name}</span>
      </div>

      {activeTab === "vpbank" ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* Clean 1-line shortcut to the Right-Side Floating AI Chat Assistant */}
          <div
            className="guided-callout"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <MessageCircleQuestion size={15} color="var(--brand-primary)" aria-hidden="true" />
              <span style={{ fontSize: 12.5 }}>
                <strong>Hỏi đáp dễ hiểu cho chủ quán:</strong> Bấm mở{" "}
                <strong>khung chat Trợ lý AI</strong> ở góc phải để hỏi tự nhiên & xem mã chứng từ.
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openRightChatDock("Sao tuần này tôi nhận ít tiền hơn?")}
              >
                Sao tuần này tôi nhận ít tiền hơn?
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm btn-has-icon"
                onClick={() => openRightChatDock()}
              >
                <MessageCircleQuestion size={13} aria-hidden="true" />
                Mở khung chat bên phải
              </button>
            </div>
          </div>

          {/* Compact AI Channel Advisory Bar (invokes SYSTEM_PROMPT_ADVISORY + Type-Safe Channel Ranking) */}
          <div
            className="guided-callout"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {workspace.vpbank_fit_consented === false ? (
              <div className="rg-attention-box is-warn" style={{ fontSize: 12, padding: "7px 10px" }}>
                <strong>Chú ý quyền riêng tư:</strong> Consent{" "}
                <strong>Gợi ý sản phẩm VPBank</strong> đang <strong>TẮT mặc định</strong> — bảng
                dưới giữ trung lập Market-First và được phép khuyên giữ nhà cung cấp hiện tại.
              </div>
            ) : null}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={14} color="var(--brand-primary)" aria-hidden="true" />
                <strong style={{ fontSize: 12.5 }}>Tư vấn 6 kênh bằng AI</strong>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                  flex: "1 1 280px",
                  justifyContent: "flex-end",
                }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ minWidth: 200, flex: "1 1 200px", maxWidth: 320, height: 30, fontSize: 12 }}
                  value={focusQuestion}
                  onChange={(e) => setFocusQuestion(e.target.value)}
                  placeholder="Hỏi thêm về kênh bán…"
                  aria-label="Câu hỏi tư vấn kênh thu tiền cho AI"
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm btn-has-icon"
                  disabled={advisoryMutation.isPending}
                  onClick={() => void handleRunAdvisory()}
                >
                  <Bot size={13} aria-hidden="true" />
                  {advisoryMutation.isPending
                    ? "Đang phân tích…"
                    : advisory
                      ? "Phân tích lại"
                      : "Phân tích 6 kênh"}
                </button>
              </div>
            </div>

            {advisoryMutation.isPending ? (
              <div className="rg-analyzing-card" role="status">
                <div className="rg-typing-header">
                  <span className="rg-typing-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span>
                    Đang phân tích phí thực tế, tốc độ trả tiền & tỷ lệ khớp cho{" "}
                    {workspace.merchant.merchant_name}…
                  </span>
                </div>
                <div className="rg-shimmer-track" aria-hidden="true">
                  <div className="rg-shimmer-bar" />
                </div>
                <div className="rg-analyzing-steps">
                  <span>1. Đọc 6 kênh & từng nhà cung cấp</span>
                  <span>→ 2. Xếp hạng Market-First (được phép Giữ kênh)</span>
                  <span>→ 3. Hậu kiểm Guardrail VND & %</span>
                </div>
              </div>
            ) : null}

            {advisoryError ? (
              <div className="banner error" role="alert">
                <span>{advisoryError}</span>
              </div>
            ) : null}

            {advisory ? (
              <div
                className="rg-attention-box"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="meta-tag">
                    {advisory.ai_mode === "live_tool_calling"
                      ? `AI trực tiếp · ${advisory.llm_metadata.model}`
                      : "Phân tích nội bộ"}
                  </span>
                  <strong style={{ fontSize: 13 }}>{advisory.headline_vi}</strong>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                  <strong>Chẩn đoán:</strong> {advisory.channel_diagnosis_vi}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-primary)" }}>
                  <strong>Đề xuất:</strong> {advisory.vpbank_recommendation_vi}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--brand-primary)" }}>
                  <strong>Tốt hơn khi:</strong> {advisory.vpbank_better_condition_vi}
                </p>
                <p style={{ margin: 0, fontSize: 11.5, color: "var(--fg-muted)" }}>
                  {advisory.disclaimer_vi}
                </p>
                {advisory.channel_rankings && advisory.channel_rankings.length > 0 ? (
                  <div className="table-scroll" style={{ marginTop: 4 }}>
                    <table className="ledger-table" style={{ fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">Kênh & Nhà cung cấp</th>
                          <th scope="col">Số liệu thật (Python)</th>
                          <th scope="col">Quyết định AI</th>
                          <th scope="col">Lựa chọn #1 thị trường → So sánh VPBank</th>
                        </tr>
                      </thead>
                      <tbody>
                        {advisory.channel_rankings.map((rk) => {
                          const isAttention =
                            rk.decision === "REDUCE_OR_DROP" ||
                            Number(rk.metrics?.effective_fee_pct ?? 0) >= 15 ||
                            (rk.metrics?.leakage_vnd ?? 0) >= 300_000;
                          return (
                          <tr
                            key={`${rk.rank}-${rk.channel_key}`}
                            className={isAttention ? "rg-row-attention" : undefined}
                          >
                            <td className="mono">{rk.rank}</td>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                <strong>{rk.channel_label}</strong>
                                {isAttention ? (
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 3,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      color: "var(--prio-p0-fg)",
                                    }}
                                  >
                                    <AlertTriangle size={11} aria-hidden="true" />
                                    Chú ý
                                  </span>
                                ) : null}
                              </div>
                              {rk.current_providers && rk.current_providers.length > 0 ? (
                                <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                                  {rk.current_providers.join(", ")}
                                </div>
                              ) : null}
                              <ProviderDetails rows={rk.provider_metrics} />
                            </td>
                            <td className="mono" style={{ whiteSpace: "nowrap", fontSize: 11.5 }}>
                              {rk.metrics ? (
                                <>
                                  <strong
                                    style={
                                      Number(rk.metrics.effective_fee_pct) >= 15
                                        ? { color: "var(--prio-p0-fg)" }
                                        : undefined
                                    }
                                  >
                                    Phí {rk.metrics.effective_fee_pct}%
                                  </strong>{" "}
                                  · Khớp {rk.metrics.match_rate_pct}%
                                  <div>
                                    {rk.metrics.avg_settlement_days !== null &&
                                    rk.metrics.avg_settlement_days !== undefined
                                      ? `Về TB ${rk.metrics.avg_settlement_days} ngày`
                                      : "Tức thì"}
                                    {rk.metrics.leakage_vnd > 0
                                      ? ` · Lệch ${formatVnd(rk.metrics.leakage_vnd)}`
                                      : " · Lệch 0 ₫"}
                                  </div>
                                </>
                              ) : (
                                "Ngoài bán hàng"
                              )}
                            </td>
                            <td>
                              <span
                                className={`prio-badge ${
                                  rk.decision === "KEEP_CURRENT"
                                    ? "prio-P4"
                                    : rk.decision === "REDUCE_OR_DROP"
                                      ? "prio-P1"
                                      : "prio-P2"
                                }`}
                              >
                                {rk.decision_label_vi}
                              </span>
                            </td>
                            <td>
                              <div>
                                <strong>#1 Thị trường:</strong> {rk.market_number_one_vi}
                              </div>
                              <div style={{ color: "var(--fg-secondary)", marginTop: 2 }}>
                                <strong>VPBank:</strong> {rk.vpbank_comparison_vi}
                              </div>
                              <div><strong>Điều kiện:</strong> {rk.vpbank_better_when_vi}</div>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {advisory.guardrail_checks && advisory.guardrail_checks.length > 0 ? (
                  <div className="guardrail-pills" style={{ marginTop: 2 }}>
                    {advisory.guardrail_checks.map((g) => (
                      <span
                        key={g.id}
                        className={`guardrail-pill${g.status === "intervened" ? " rg-guardrail-alert-pill" : ""}`}
                        title={g.detail_vi}
                      >
                        <ShieldCheck size={12} aria-hidden="true" />
                        {g.name_vi} · {g.status === "intervened" ? "Đã bắt lỗi AI" : "Đạt"}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div
            className="table-scroll"
            role="region"
            aria-label="Gợi ý dịch vụ VPBank phù hợp"
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">Giải pháp</th>
                  <th scope="col">Ưu tiên</th>
                  <th scope="col">Phương án thị trường</th>
                  <th scope="col">VPBank gần nhất & Khi nào tốt hơn</th>
                </tr>
              </thead>
              <tbody>
                {workspace.vpbank_fit.map((rec) => (
                  <tr key={rec.product}>
                    <td style={{ fontWeight: 600, color: "var(--brand-primary)", width: "22%" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{rec.product}</span>
                        {rec.action_label_vi ? (
                          <span className="meta-tag" style={{ alignSelf: "flex-start" }}>
                            {rec.action_label_vi}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <span className="meta-tag">{rec.priority}</span>
                    </td>
                    <td style={{ color: "var(--fg-secondary)", fontSize: 12.5, width: "28%" }}>
                      {rec.market_best_vi}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <span style={{ color: "var(--fg-primary)", fontSize: 12.5 }}>
                          {rec.vpbank_closest_vi}
                        </span>
                        {rec.better_choice_condition_vi ? (
                          <span style={{ color: "var(--brand-primary)", fontSize: 12 }}>
                            <strong>Tốt hơn khi:</strong> {rec.better_choice_condition_vi}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            style={{
              padding: "8px 14px",
              borderTop: "1px solid var(--border-subtle)",
              fontSize: 11.5,
              color: "var(--fg-muted)",
            }}
          >
            Lưu ý: Gợi ý theo nguyên tắc khách quan (giữ kênh đang bán tốt nếu phù hợp). Biểu phí
            và tốc độ quyết toán VPBank là giả định minh họa — cần xác nhận chính thức từ VPBank.
          </div>
        </div>
      ) : activeTab === "channels" ? (
        <div
          className="table-scroll"
          role="region"
          aria-label="Thống kê theo 6 kênh bán hàng"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Kênh bán</th>
                <th scope="col" className="num">
                  Số đơn (Lệch)
                </th>
                <th scope="col" className="num">
                  Tỷ lệ khớp
                </th>
                <th scope="col" className="num">
                  Khấu trừ & Phí thực tế
                </th>
                <th scope="col" className="num">
                  Tốc độ tiền về
                </th>
                <th scope="col" className="num">
                  Đáng ra nhận
                </th>
                <th scope="col" className="num">
                  Tiền đang lệch
                </th>
              </tr>
            </thead>
            <tbody>
              {[...workspace.channels_6]
                .sort((a, b) => b.leakage_vnd - a.leakage_vnd)
                .map((ch) => (
                  <tr key={ch.key}>
                  <td style={{ fontWeight: 500 }}>{ch.label}<ProviderDetails rows={ch.provider_metrics} /></td>
                    <td className="num tabular">
                      {ch.orders} ({ch.exceptions} lệch)
                    </td>
                    <td className="num tabular">{ch.match_rate_pct ?? "100.00"}%</td>
                    <td className="num mono">
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                        <span>{formatVnd(ch.deductions_vnd ?? 0, locale)}</span>
                        <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                          {ch.effective_fee_pct ?? "0.00"}% GMV
                        </span>
                      </div>
                    </td>
                    <td className="num tabular">
                      {ch.avg_settlement_days !== null && ch.avg_settlement_days !== undefined
                        ? ch.avg_settlement_days === 0
                          ? "Trong ngày"
                          : `${ch.avg_settlement_days} ngày`
                        : "Chưa về"}
                    </td>
                    <td className="num mono">{formatVnd(ch.expected_vnd, locale)}</td>
                    <td
                      className="num mono"
                      style={{
                        fontWeight: ch.leakage_vnd > 0 ? 600 : 400,
                        color: ch.leakage_vnd > 0 ? "var(--prio-p1-fg)" : "var(--fg-muted)",
                      }}
                    >
                      {formatVnd(ch.leakage_vnd, locale)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="table-scroll"
          role="region"
          aria-label="Báo có ngoài bán hàng và điều chỉnh kỳ đã tách khỏi doanh thu"
          tabIndex={0}
        >
          <div className="guided-callout" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
            <span>
              Tự động tách tiền lãi, phí tài khoản, tiền chủ quán nạp thêm và khoản cấn trừ quảng
              cáo để không cộng nhầm vào doanh thu bán hàng.
            </span>
          </div>
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Mã chứng từ</th>
                <th scope="col">Loại giao dịch</th>
                <th scope="col" className="num">
                  Số tiền
                </th>
                <th scope="col">Nội dung & Hướng dẫn hạch toán</th>
              </tr>
            </thead>
            <tbody>
              {nonSalesLines.map((line) => (
                <tr key={line.statement_line_id}>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <span className="mono" style={{ fontWeight: 600 }} translate="no">
                        {line.statement_line_id}
                      </span>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                        {line.booking_date}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="meta-tag">{line.category_vi}</span>
                      {line.aml_risk === "high" ? (
                        <span className="prio-badge prio-P1">Cần kiểm tra trộn dòng tiền</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="num mono" style={{ fontWeight: 600 }}>
                    {formatVnd(line.amount_vnd, locale)}
                  </td>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 12.5 }}>{line.advisory_vi || line.description}</span>
                      {line.description && line.advisory_vi ? (
                        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          Sao kê: {line.description}
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {periodAdjustments.map((adj) => (
                <tr key={adj.line_id}>
                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <span className="mono" style={{ fontWeight: 600 }} translate="no">
                        {adj.line_id}
                      </span>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                        {adj.settlement_id}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className="meta-tag">Điều chỉnh kỳ · {adj.provider_code}</span>
                  </td>
                  <td className="num mono" style={{ fontWeight: 600 }}>
                    {formatVnd(adj.amount_vnd, locale)}
                  </td>
                  <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    {adj.description || "Khoản cấn trừ theo kỳ không gắn mã đơn hàng."}
                  </td>
                </tr>
              ))}
              {nonSalesLines.length === 0 && periodAdjustments.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--fg-muted)" }}>
                    Cửa hàng này không có giao dịch ngoài bán hàng hoặc khoản điều chỉnh kỳ nào.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

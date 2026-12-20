import { Bot, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { useChannelAdvisoryMutation } from "../hooks";
import { ChannelAdvisoryResponse, WorkspaceResponse } from "../types";

export type InsightsTab = "vpbank" | "channels" | "nonsales";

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

  return (
    <section
      className="ledger-sheet"
      aria-label="Gợi ý dịch vụ VPBank, kênh bán và giao dịch ngoài bán hàng"
    >
      <div className="ledger-toolbar">
        <div className="seg-tabs" role="tablist" aria-label="Chế độ xem kênh bán và dịch vụ VPBank">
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
          {/* Live AI Channel Advisory Bar (invokes SYSTEM_PROMPT_ADVISORY) */}
          <div
            className="guided-callout"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Sparkles size={14} color="var(--brand-primary)" aria-hidden="true" />
                <strong style={{ fontSize: 12.5 }}>
                  Tư vấn tối ưu kênh bằng Trợ lý AI (Market-First · chỉ đọc số liệu đã kiểm chứng)
                </strong>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: "1 1 320px", justifyContent: "flex-end" }}>
                <input
                  type="text"
                  className="input"
                  style={{ minWidth: 210, flex: "1 1 210px", maxWidth: 340, height: 30, fontSize: 12 }}
                  value={focusQuestion}
                  onChange={(e) => setFocusQuestion(e.target.value)}
                  placeholder="Hỏi thêm (vd: Có nên giảm bớt kênh COD không?)"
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
                    ? "AI đang phân tích 6 kênh…"
                    : advisory
                      ? "Phân tích lại bằng AI"
                      : "Nhờ AI phân tích 6 kênh"}
                </button>
              </div>
            </div>

            {advisoryError ? (
              <div className="banner error" role="alert">
                <span>{advisoryError}</span>
              </div>
            ) : null}

            {advisory ? (
              <div
                style={{
                  background: "var(--surface-bg)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                  padding: "10px 12px",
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
                  <strong>Chẩn đoán kênh:</strong> {advisory.channel_diagnosis_vi}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-primary)" }}>
                  <strong>Đề xuất Market-First & VPBank:</strong> {advisory.vpbank_recommendation_vi}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--brand-primary)" }}>
                  <strong>Điều kiện để VPBank tốt hơn:</strong> {advisory.vpbank_better_condition_vi}
                </p>
                <p style={{ margin: 0, fontSize: 11.5, color: "var(--fg-muted)" }}>
                  {advisory.disclaimer_vi}
                </p>
                {advisory.guardrail_checks && advisory.guardrail_checks.length > 0 ? (
                  <div className="guardrail-pills" style={{ marginTop: 2 }}>
                    {advisory.guardrail_checks.map((g) => (
                      <span
                        key={g.id}
                        className="guardrail-pill"
                        title={g.detail_vi}
                        style={
                          g.status === "intervened"
                            ? {
                                borderColor: "var(--prio-p1-fg)",
                                color: "var(--prio-p1-fg)",
                              }
                            : undefined
                        }
                      >
                        <ShieldCheck size={12} aria-hidden="true" />
                        {g.name_vi} ({g.status === "intervened" ? "Đã kiểm soát" : "Đạt"})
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
                  <th scope="col">Hành động & Giải pháp</th>
                  <th scope="col">Mức ưu tiên</th>
                  <th scope="col">Phương án tốt nhất thị trường</th>
                  <th scope="col">Phương án VPBank gần nhất & Điều kiện chọn VPBank</th>
                </tr>
              </thead>
              <tbody>
                {workspace.vpbank_fit.map((rec) => (
                  <tr key={rec.product}>
                    <td style={{ fontWeight: 600, color: "var(--brand-primary)" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span>{rec.product}</span>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          {rec.action_label_vi ? (
                            <span className="meta-tag">{rec.action_label_vi}</span>
                          ) : null}
                          {rec.is_market_first ? (
                            <span className="meta-tag">Giữ kênh thị trường</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="meta-tag">{rec.priority}</span>
                    </td>
                    <td style={{ color: "var(--fg-secondary)", fontSize: 12.5 }}>
                      {rec.market_best_vi}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ color: "var(--fg-primary)", fontSize: 12.5 }}>
                          {rec.vpbank_closest_vi}
                        </span>
                        {rec.better_choice_condition_vi ? (
                          <span style={{ color: "var(--brand-primary)", fontSize: 12 }}>
                            <strong>Khi nào VPBank tốt hơn:</strong> {rec.better_choice_condition_vi}
                          </span>
                        ) : null}
                        {rec.fee_note ? (
                          <span style={{ color: "var(--fg-muted)", fontSize: 11.5 }}>
                            Lưu ý: {rec.fee_note}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
                    <td style={{ fontWeight: 500 }}>{ch.label}</td>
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
              Hệ thống tự động tách riêng tiền lãi ngân hàng, phí tài khoản, tiền chủ quán nạp thêm
              và các khoản cấn trừ quảng cáo không gắn đơn để không cộng nhầm vào doanh thu bán
              hàng.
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

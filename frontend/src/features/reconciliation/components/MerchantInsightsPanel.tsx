import { Bot, MessageCircleQuestion, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { useChannelAdvisoryMutation, useOwnerQuestionMutation } from "../hooks";
import { ChannelAdvisoryResponse, OwnerQaResponse, WorkspaceResponse } from "../types";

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
  const ownerQaMutation = useOwnerQuestionMutation(merchantId);
  const [advisory, setAdvisory] = useState<ChannelAdvisoryResponse | null>(null);
  const [focusQuestion, setFocusQuestion] = useState("");
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);
  const [ownerQuestion, setOwnerQuestion] = useState("Sao tuần này tôi nhận ít tiền hơn?");
  const [ownerAnswer, setOwnerAnswer] = useState<OwnerQaResponse | null>(null);
  const [ownerError, setOwnerError] = useState<string | null>(null);

  useEffect(() => {
    setAdvisory(null);
    setAdvisoryError(null);
    setOwnerAnswer(null);
    setOwnerError(null);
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

  const handleAskOwner = async (customQ?: string) => {
    const qText = (customQ ?? ownerQuestion).trim();
    if (!qText) return;
    setOwnerQuestion(qText);
    setOwnerError(null);
    try {
      const res = await ownerQaMutation.mutateAsync({
        merchantId,
        question: qText,
      });
      setOwnerAnswer(res);
    } catch (err) {
      setOwnerError(
        err instanceof ApiClientError
          ? err.message
          : "Chưa trả lời được câu hỏi cho chủ hộ kinh doanh.",
      );
    }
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
          {/* Household Owner Plain-Vietnamese Q&A Box (cites ORD/STL/BNK IDs) */}
          <div
            className="guided-callout"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <MessageCircleQuestion size={14} color="var(--brand-primary)" aria-hidden="true" />
                <strong style={{ fontSize: 12.5 }}>
                  Hỏi nhanh cho Chủ hộ kinh doanh (dẫn mã chứng từ thật)
                </strong>
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {[
                  "Sao tuần này tôi nhận ít tiền hơn?",
                  "Kênh nào đang ngốn phí nhiều nhất?",
                  "Đơn nào kẹt tiền cần đòi gấp?",
                ].map((presetQ) => (
                  <button
                    key={presetQ}
                    type="button"
                    className="btn btn-sm"
                    style={{ fontSize: 11, padding: "2px 8px" }}
                    disabled={ownerQaMutation.isPending}
                    onClick={() => void handleAskOwner(presetQ)}
                  >
                    {presetQ}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <input
                type="text"
                className="input"
                style={{ flex: "1 1 260px", height: 30, fontSize: 12 }}
                value={ownerQuestion}
                onChange={(e) => setOwnerQuestion(e.target.value)}
                placeholder="Ví dụ: Sao tuần này tôi nhận ít tiền hơn?"
                aria-label="Câu hỏi nhanh cho chủ hộ kinh doanh"
              />
              <button
                type="button"
                className="btn btn-primary btn-sm btn-has-icon"
                disabled={ownerQaMutation.isPending}
                onClick={() => void handleAskOwner()}
              >
                <MessageCircleQuestion size={13} aria-hidden="true" />
                {ownerQaMutation.isPending ? "Đang trả lời…" : "Hỏi trợ lý"}
              </button>
            </div>
            {ownerError ? (
              <div className="banner error" role="alert">
                <span>{ownerError}</span>
              </div>
            ) : null}
            {ownerAnswer ? (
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
                    {ownerAnswer.ai_mode === "live_tool_calling"
                      ? `AI trực tiếp · ${ownerAnswer.llm_metadata.model}`
                      : "Phân tích nội bộ Python"}
                  </span>
                  <strong style={{ fontSize: 12.5 }}>{ownerAnswer.question}</strong>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: "var(--fg-primary)" }}>
                  {ownerAnswer.plain_answer_vi}
                </p>
                {ownerAnswer.period_comparison_vi ? (
                  <p style={{ margin: 0, fontSize: 12, color: "var(--fg-secondary)" }}>
                    <strong>So sánh kỳ:</strong> {ownerAnswer.period_comparison_vi}
                  </p>
                ) : null}
                {ownerAnswer.action_tip_vi ? (
                  <p style={{ margin: 0, fontSize: 12, color: "var(--brand-primary)" }}>
                    <strong>Gợi ý làm ngay:</strong> {ownerAnswer.action_tip_vi}
                  </p>
                ) : null}
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>Mã bản ghi dẫn chứng:</span>
                  {ownerAnswer.cited_record_ids.map((rid) => (
                    <code
                      key={rid}
                      translate="no"
                      style={{
                        padding: "1px 6px",
                        background: "var(--bg-subtle)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 4,
                        fontSize: 11,
                      }}
                    >
                      {rid}
                    </code>
                  ))}
                </div>
                {ownerAnswer.guardrail_checks && ownerAnswer.guardrail_checks.length > 0 ? (
                  <div className="guardrail-pills">
                    {ownerAnswer.guardrail_checks.map((g) => (
                      <span
                        key={g.id}
                        className="guardrail-pill"
                        title={g.detail_vi}
                        style={
                          g.status === "intervened"
                            ? { borderColor: "var(--prio-p0-fg)", color: "var(--prio-p0-fg)" }
                            : undefined
                        }
                      >
                        <ShieldCheck size={12} aria-hidden="true" />
                        {g.name_vi} · {g.status === "intervened" ? "Đã kiểm soát" : "Đạt"}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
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
              <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                Consent <strong>Gợi ý sản phẩm VPBank</strong> đang <strong>TẮT mặc định</strong>{" "}
                — phân tích dưới đây giữ trung lập Market-First và được phép khuyên giữ nhà cung cấp
                hiện tại. Chủ cửa hàng có thể bật Consent trong mục Quản trị.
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
                  gap: 5,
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
                        {advisory.channel_rankings.map((rk) => (
                          <tr key={`${rk.rank}-${rk.channel_key}`}>
                            <td className="mono">{rk.rank}</td>
                            <td>
                              <strong>{rk.channel_label}</strong>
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
                                  Phí {rk.metrics.effective_fee_pct}% · Khớp {rk.metrics.match_rate_pct}%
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
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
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
                                borderColor: "var(--prio-p0-fg)",
                                color: "var(--prio-p0-fg)",
                              }
                            : undefined
                        }
                      >
                        <ShieldCheck size={12} aria-hidden="true" />
                        {g.name_vi} · {g.status === "intervened" ? "Đã kiểm soát" : "Đạt"}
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

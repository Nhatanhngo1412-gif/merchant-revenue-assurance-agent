import { AlertTriangle, Bot, MessageCircleQuestion, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import {
  pickText,
  trAdvisory,
  trAdvisoryRanking,
  trChannel,
  trGuardrailDetail,
  trGuardrailName,
  trNonSalesAdvisory,
  trNonSalesCategory,
  trPriorityWord,
  trVpbankFit,
} from "../../../shared/i18n/domainLabels";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { useChannelAdvisoryMutation } from "../hooks";
import { ChannelAdvisoryResponse, WorkspaceResponse } from "../types";

export type InsightsTab = "vpbank" | "channels" | "nonsales";

function stripEmDash(text: string | null | undefined): string {
  return (text ?? "").replace(/\s*—\s*/g, " · ");
}

function ProviderDetails({
  rows,
  locale,
}: {
  rows: WorkspaceResponse["channels_6"][number]["provider_metrics"];
  locale: "vi" | "en";
}) {
  if (!rows?.length) return null;
  const vi = locale === "vi";
  return (
    <details style={{ marginTop: 6, whiteSpace: "normal", fontSize: 12 }}>
      <summary style={{ cursor: "pointer" }}>
        {vi
          ? `Hiệu suất từng nhà cung cấp (${rows.length})`
          : `Per-provider performance (${rows.length})`}
      </summary>
      {rows.map((row) => (
        <div key={row.provider_code} style={{ minWidth: 220, marginTop: 5 }}>
          <strong>{row.provider_code}</strong> · {row.orders} {vi ? "đơn · phí" : "orders · fee"}{" "}
          {row.effective_fee_pct}%
          <br />
          {vi ? "Khớp" : "Matched"} {row.match_rate_pct}% ·{" "}
          {row.avg_settlement_days === null
            ? vi
              ? "Chưa về"
              : "Pending"
            : vi
              ? `${row.avg_settlement_days} ngày`
              : `${row.avg_settlement_days} days`}
          <br />
          {vi ? "Lệch" : "Variance"} {formatVnd(row.leakage_vnd, locale)}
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
  const vi = locale === "vi";
  const nonSalesLines = workspace.non_sales_lines ?? [];
  const periodAdjustments = workspace.period_adjustments ?? [];
  const merchantId = workspace.merchant.merchant_id;

  const advisoryMutation = useChannelAdvisoryMutation(merchantId);
  const [advisory, setAdvisory] = useState<ChannelAdvisoryResponse | null>(null);
  const advisoryCopy = advisory ? trAdvisory(advisory, locale) : null;
  const [focusQuestion, setFocusQuestion] = useState("");
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);
  const [rankSortDir, setRankSortDir] = useState<"ascending" | "descending">("ascending");
  const [fitSortDir, setFitSortDir] = useState<"ascending" | "descending">("ascending");
  const [channelSortDir, setChannelSortDir] = useState<"ascending" | "descending">("descending");
  const [nonSalesSortDir, setNonSalesSortDir] = useState<"ascending" | "descending">("descending");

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
          : vi
            ? "Chưa gọi được phân tích tư vấn kênh cho cửa hàng này."
            : "Could not run channel advisory for this store.",
      );
    }
  };

  const openRightChatDock = (question?: string) => {
    window.dispatchEvent(new CustomEvent("revguard:open-assistant", { detail: { question } }));
  };

  return (
    <section
      className="ledger-sheet"
      aria-label={
        vi
          ? "Gợi ý dịch vụ VPBank, kênh bán và giao dịch ngoài bán hàng"
          : "VPBank advisory, channel breakdown, and non-sales entries"
      }
    >
      <div className="ledger-toolbar">
        <div
          className="seg-tabs"
          role="tablist"
          aria-label={vi ? "Chế độ xem phân tích và tư vấn" : "Insights and advisory views"}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "vpbank"}
            className={`seg-tab${activeTab === "vpbank" ? " is-active" : ""}`}
            onClick={() => onChangeTab("vpbank")}
          >
            {vi
              ? `Gợi ý dịch vụ VPBank (${workspace.vpbank_fit.length})`
              : `VPBank Solutions (${workspace.vpbank_fit.length})`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "channels"}
            className={`seg-tab${activeTab === "channels" ? " is-active" : ""}`}
            onClick={() => onChangeTab("channels")}
          >
            {vi
              ? `Theo 6 kênh bán (${workspace.channels_6.length})`
              : `By 6 Channels (${workspace.channels_6.length})`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "nonsales"}
            className={`seg-tab${activeTab === "nonsales" ? " is-active" : ""}`}
            onClick={() => onChangeTab("nonsales")}
          >
            {vi
              ? `Ngoài bán hàng & Điều chỉnh kỳ (${nonSalesLines.length + periodAdjustments.length})`
              : `Non-Sales & Adjustments (${nonSalesLines.length + periodAdjustments.length})`}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm btn-has-icon"
            onClick={() => openRightChatDock()}
          >
            <MessageCircleQuestion size={13} aria-hidden="true" />
            {vi ? "Hỏi đáp chủ quán" : "Owner Q&A"}
          </button>
        </div>
      </div>

      {activeTab === "vpbank" ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* Compact AI Channel Advisory Bar */}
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
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <label
                  htmlFor="advisory-focus-input"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "var(--fg-primary)",
                  }}
                >
                  <Bot size={15} color="var(--brand-primary)" aria-hidden="true" />
                  <span>{vi ? "Tư vấn 6 kênh bằng AI" : "AI 6-Channel Advisory"}</span>
                </label>
                <span className="meta-tag">
                  {vi ? "Khách quan · Market-First" : "Market-First neutral"}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  flex: "1 1 280px",
                  justifyContent: "flex-end",
                }}
              >
                <input
                  id="advisory-focus-input"
                  type="text"
                  className="input"
                  style={{ minWidth: 200, flex: "1 1 220px", maxWidth: 320 }}
                  value={focusQuestion}
                  onChange={(e) => setFocusQuestion(e.target.value)}
                  placeholder={
                    vi
                      ? "Ví dụ: kênh COD nào phí cao nhất?"
                      : "E.g. Which COD carrier has the highest fee?"
                  }
                />
                <button
                  type="button"
                  className="btn btn-primary btn-has-icon"
                  disabled={advisoryMutation.isPending}
                  onClick={() => void handleRunAdvisory()}
                >
                  <Bot size={14} aria-hidden="true" />
                  {advisoryMutation.isPending
                    ? vi
                      ? "Đang phân tích…"
                      : "Analyzing…"
                    : advisory
                      ? vi
                        ? "Phân tích lại"
                        : "Re-analyze"
                      : vi
                        ? "Phân tích 6 kênh"
                        : "Analyze 6 Channels"}
                </button>
              </div>
            </div>

            {advisoryMutation.isPending ? (
              <div className="rg-analyzing-card" role="status">
                <div className="rg-typing-header">
                  <span className="rg-thinking-dot" aria-hidden="true" />
                  <span>
                    {vi
                      ? `Đang phân tích phí thực tế, tốc độ trả tiền & tỷ lệ khớp cho ${workspace.merchant.merchant_name}…`
                      : `Analyzing effective fees, payout speed & match rates for ${workspace.merchant.merchant_name}…`}
                  </span>
                </div>
                <div className="rg-analyzing-steps">
                  <span>
                    {vi ? "1. Đọc 6 kênh & từng nhà cung cấp" : "1. Read 6 channels & providers"}
                  </span>
                  <span>
                    {vi
                      ? "· 2. Xếp hạng Market-First (được phép Giữ kênh)"
                      : "· 2. Rank Market-First (Keep allowed)"}
                  </span>
                  <span>
                    {vi ? "· 3. Hậu kiểm Guardrail VND & %" : "· 3. Verify VND & % guardrails"}
                  </span>
                </div>
              </div>
            ) : null}

            {advisoryError ? (
              <div className="banner error" role="alert">
                <span>{stripEmDash(advisoryError)}</span>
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
                      ? `${vi ? "AI trực tiếp" : "Live AI"} · ${advisory.llm_metadata.model}`
                      : vi
                        ? "Phân tích nội bộ"
                        : "Built-in analysis"}
                  </span>
                  <strong style={{ fontSize: 13 }}>{stripEmDash(advisoryCopy?.headline)}</strong>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                  <strong>{vi ? "Chẩn đoán:" : "Diagnosis:"}</strong>{" "}
                  {stripEmDash(advisoryCopy?.diagnosis)}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-primary)" }}>
                  <strong>{vi ? "Đề xuất:" : "Recommendation:"}</strong>{" "}
                  {stripEmDash(advisoryCopy?.recommendation)}
                </p>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--brand-primary)" }}>
                  <strong>{vi ? "Tốt hơn khi:" : "Better when:"}</strong>{" "}
                  {stripEmDash(advisoryCopy?.betterCondition)}
                </p>
                <p style={{ margin: 0, fontSize: 11.5, color: "var(--fg-muted)" }}>
                  {stripEmDash(advisoryCopy?.disclaimer)}
                </p>
                {advisory.channel_rankings && advisory.channel_rankings.length > 0 ? (
                  <div className="table-scroll" style={{ marginTop: 4 }}>
                    <table className="ledger-table" style={{ fontSize: 12 }}>
                      <thead>
                        <tr>
                          <SortHeader
                            label="#"
                            direction={rankSortDir}
                            onToggle={() =>
                              setRankSortDir((d) =>
                                d === "ascending" ? "descending" : "ascending",
                              )
                            }
                          />
                          <th scope="col">
                            {vi ? "Kênh & Nhà cung cấp" : "Channel & Providers"}
                          </th>
                          <th scope="col">
                            {vi ? "Số liệu đối soát" : "Verified Metrics"}
                          </th>
                          <th scope="col">{vi ? "Quyết định AI" : "AI Decision"}</th>
                          <th scope="col">
                            {vi
                              ? "Lựa chọn #1 thị trường → So sánh VPBank"
                              : "Market #1 vs. VPBank Comparison"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(rankSortDir === "ascending"
                          ? advisory.channel_rankings
                          : [...advisory.channel_rankings].reverse()
                        ).map((rk) => {
                          const isAttention =
                            rk.decision === "REDUCE_OR_DROP" ||
                            Number(rk.metrics?.effective_fee_pct ?? 0) >= 15 ||
                            (rk.metrics?.leakage_vnd ?? 0) >= 300_000;
                          const rkCopy = trAdvisoryRanking(rk, locale);
                          return (
                            <tr
                              key={`${rk.rank}-${rk.channel_key}`}
                              className={isAttention ? "rg-row-attention" : undefined}
                            >
                              <td className="mono">{rk.rank}</td>
                              <td>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <strong>{trChannel(rk.channel_label, locale)}</strong>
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
                                      {vi ? "Chú ý" : "Attention"}
                                    </span>
                                  ) : null}
                                </div>
                                {rk.current_providers && rk.current_providers.length > 0 ? (
                                  <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                                    {rk.current_providers.join(", ")}
                                  </div>
                                ) : null}
                                <ProviderDetails rows={rk.provider_metrics} locale={locale} />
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
                                      {vi ? "Phí" : "Fee"} {rk.metrics.effective_fee_pct}%
                                    </strong>{" "}
                                    · {vi ? "Khớp" : "Match"} {rk.metrics.match_rate_pct}%
                                    <div>
                                      {rk.metrics.avg_settlement_days !== null &&
                                      rk.metrics.avg_settlement_days !== undefined
                                        ? vi
                                          ? `Về TB ${rk.metrics.avg_settlement_days} ngày`
                                          : `Avg ${rk.metrics.avg_settlement_days}d`
                                        : vi
                                          ? "Tức thì"
                                          : "Instant"}
                                      {rk.metrics.leakage_vnd > 0
                                        ? ` · ${vi ? "Lệch" : "Var"} ${formatVnd(rk.metrics.leakage_vnd, locale)}`
                                        : ` · ${vi ? "Lệch" : "Var"} ${formatVnd(0, locale)}`}
                                    </div>
                                  </>
                                ) : vi ? (
                                  "Ngoài bán hàng"
                                ) : (
                                  "Non-sales"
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
                                  {rkCopy.decisionLabel}
                                </span>
                              </td>
                              <td>
                                <div>
                                  <strong>{vi ? "#1 Thị trường:" : "Market #1:"}</strong>{" "}
                                  {stripEmDash(rkCopy.marketNumberOne)}
                                </div>
                                <div style={{ color: "var(--fg-secondary)", marginTop: 2 }}>
                                  <strong>VPBank:</strong> {stripEmDash(rkCopy.vpbankComparison)}
                                </div>
                                <div>
                                  <strong>{vi ? "Điều kiện:" : "Condition:"}</strong>{" "}
                                  {stripEmDash(rkCopy.vpbankBetterWhen)}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {advisory.guardrail_checks &&
                advisory.guardrail_checks.some((g) => g.status === "intervened") ? (
                  <div className="guardrail-pills" style={{ marginTop: 2 }}>
                    {advisory.guardrail_checks
                      .filter((g) => g.status === "intervened")
                      .map((g) => (
                        <span
                          key={g.id}
                          className="guardrail-pill rg-guardrail-alert-pill"
                          title={trGuardrailDetail(g.id, g.detail_vi, undefined, locale)}
                        >
                          <ShieldCheck size={12} aria-hidden="true" />
                          {trGuardrailName(g.id, g.name_vi, locale)}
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
            aria-label={vi ? "Gợi ý dịch vụ VPBank phù hợp" : "VPBank solution fit matrix"}
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">{vi ? "Giải pháp" : "Solution"}</th>
                  <SortHeader
                    label={vi ? "Ưu tiên" : "Priority"}
                    direction={fitSortDir}
                    onToggle={() =>
                      setFitSortDir((d) => (d === "ascending" ? "descending" : "ascending"))
                    }
                  />
                  <th scope="col">{vi ? "Phương án thị trường" : "Market Option"}</th>
                  <th scope="col">
                    {vi ? "VPBank gần nhất & Khi nào tốt hơn" : "Closest VPBank & When Better"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(fitSortDir === "ascending"
                  ? workspace.vpbank_fit
                  : [...workspace.vpbank_fit].reverse()
                ).map((rec) => {
                  const fitCopy = trVpbankFit(rec, locale);
                  return (
                  <tr key={rec.product}>
                    <td style={{ fontWeight: 600, color: "var(--brand-primary)", width: "22%" }}>
                      {stripEmDash(fitCopy.product)}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <span className="meta-tag">{trPriorityWord(rec.priority, locale)}</span>
                    </td>
                    <td style={{ color: "var(--fg-secondary)", fontSize: 12.5, width: "28%" }}>
                      {stripEmDash(fitCopy.marketBest)}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <span style={{ color: "var(--fg-primary)", fontSize: 12.5 }}>
                          {stripEmDash(fitCopy.vpbankClosest)}
                        </span>
                        {fitCopy.betterCondition ? (
                          <span style={{ color: "var(--brand-primary)", fontSize: 12 }}>
                            <strong>{vi ? "Tốt hơn khi:" : "Better when:"}</strong>{" "}
                            {stripEmDash(fitCopy.betterCondition)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === "channels" ? (
        <div
          className="table-scroll"
          role="region"
          aria-label={vi ? "Thống kê theo 6 kênh bán hàng" : "Breakdown across 6 sales channels"}
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">{vi ? "Kênh bán" : "Channel"}</th>
                <th scope="col" className="num">
                  {vi ? "Số đơn (Lệch)" : "Orders (Exceptions)"}
                </th>
                <th scope="col" className="num">
                  {vi ? "Tỷ lệ khớp" : "Match Rate"}
                </th>
                <th scope="col" className="num">
                  {vi ? "Khấu trừ & Phí thực tế" : "Deductions & Effective Fee"}
                </th>
                <th scope="col" className="num">
                  {vi ? "Tốc độ tiền về" : "Payout Speed"}
                </th>
                <th scope="col" className="num">
                  {vi ? "Đáng ra nhận" : "Expected Net"}
                </th>
                <SortHeader
                  label={vi ? "Tiền đang lệch" : "Open Variance"}
                  numeric
                  direction={channelSortDir}
                  onToggle={() =>
                    setChannelSortDir((d) => (d === "descending" ? "ascending" : "descending"))
                  }
                />
              </tr>
            </thead>
            <tbody>
              {[...workspace.channels_6]
                .sort((a, b) =>
                  channelSortDir === "descending"
                    ? b.leakage_vnd - a.leakage_vnd
                    : a.leakage_vnd - b.leakage_vnd,
                )
                .map((ch) => (
                  <tr key={ch.key}>
                    <td style={{ fontWeight: 500 }}>
                      {trChannel(ch.label, locale)}
                      <ProviderDetails rows={ch.provider_metrics} locale={locale} />
                    </td>
                    <td className="num tabular">
                      {ch.orders} ({ch.exceptions} {vi ? "lệch" : "exc"})
                    </td>
                    <td className="num tabular">{ch.match_rate_pct ?? "100.00"}%</td>
                    <td className="num mono">
                      <div
                        style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}
                      >
                        <span>{formatVnd(ch.deductions_vnd ?? 0, locale)}</span>
                        <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                          {ch.effective_fee_pct ?? "0.00"}% GMV
                        </span>
                      </div>
                    </td>
                    <td className="num tabular">
                      {ch.avg_settlement_days !== null && ch.avg_settlement_days !== undefined
                        ? ch.avg_settlement_days === 0
                          ? vi
                            ? "Trong ngày"
                            : "Same day"
                          : vi
                            ? `${ch.avg_settlement_days} ngày`
                            : `${ch.avg_settlement_days} days`
                        : vi
                          ? "Chưa về"
                          : "Pending"}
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
          aria-label={
            vi
              ? "Báo có ngoài bán hàng và điều chỉnh kỳ đã tách khỏi doanh thu"
              : "Non-sales credits and period adjustments isolated from revenue"
          }
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <SortHeader
                  label={vi ? "Mã chứng từ" : "Record ID"}
                  direction={nonSalesSortDir}
                  onToggle={() =>
                    setNonSalesSortDir((d) => (d === "descending" ? "ascending" : "descending"))
                  }
                />
                <th scope="col">{vi ? "Loại giao dịch" : "Category"}</th>
                <th scope="col" className="num">
                  {vi ? "Số tiền" : "Amount"}
                </th>
                <th scope="col">
                  {vi ? "Ghi chú hạch toán" : "Accounting Note"}
                </th>
              </tr>
            </thead>
            <tbody>
              {(nonSalesSortDir === "descending"
                ? nonSalesLines
                : [...nonSalesLines].reverse()
              ).map((line) => (
                <tr key={line.statement_line_id}>
                  <td className="mono" style={{ fontWeight: 600 }} translate="no">
                    {line.statement_line_id}
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="meta-tag">{trNonSalesCategory(line, locale)}</span>
                      {line.aml_risk === "high" ? (
                        <span className="prio-badge prio-P1">
                          {vi ? "Trộn dòng tiền" : "Commingled"}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="num mono" style={{ fontWeight: 600 }}>
                    {formatVnd(line.amount_vnd, locale)}
                  </td>
                  <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    {stripEmDash(
                      trNonSalesAdvisory(line, locale) ||
                        pickText(locale, line.advisory_vi, line.advisory_en, line.description),
                    )}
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
                    <span className="meta-tag">
                      {vi ? "Điều chỉnh kỳ" : "Period adjustment"} · {adj.provider_code}
                    </span>
                  </td>
                  <td className="num mono" style={{ fontWeight: 600 }}>
                    {formatVnd(adj.amount_vnd, locale)}
                  </td>
                  <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    {vi
                      ? stripEmDash(adj.description) ||
                        "Khoản cấn trừ theo kỳ không gắn mã đơn hàng."
                      : stripEmDash(adj.description_en) ||
                        `Period-level deduction from ${adj.provider_code} without an order ID.`}
                  </td>
                </tr>
              ))}
              {nonSalesLines.length === 0 && periodAdjustments.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--fg-muted)" }}>
                    {vi
                      ? "Cửa hàng này không có giao dịch ngoài bán hàng hoặc khoản điều chỉnh kỳ nào."
                      : "No non-sales transactions or period adjustments found for this store."}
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

import { formatVnd } from "../../../shared/format/vnd";
import { WorkspaceResponse } from "../types";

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
        <div
          className="table-scroll"
          role="region"
          aria-label="Gợi ý dịch vụ VPBank phù hợp"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">Giải pháp gợi ý</th>
                <th scope="col">Mức ưu tiên</th>
                <th scope="col">Phương án tốt nhất thị trường</th>
                <th scope="col">Phương án VPBank gần nhất</th>
              </tr>
            </thead>
            <tbody>
              {workspace.vpbank_fit.map((rec) => (
                <tr key={rec.product}>
                  <td style={{ fontWeight: 600, color: "var(--brand-primary)" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span>{rec.product}</span>
                      {rec.is_market_first ? (
                        <span className="meta-tag" style={{ alignSelf: "flex-start" }}>
                          Giữ kênh thị trường + gom đầu nhận VPBank
                        </span>
                      ) : null}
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
                  Số đơn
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

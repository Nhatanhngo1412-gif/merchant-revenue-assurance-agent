import { useI18n } from "../../../providers/I18nProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { PortfolioOverview } from "../types";

export function AmlSignalsTable({
  items,
  embedded = false,
}: {
  items: PortfolioOverview["aml_alerts"];
  embedded?: boolean;
}) {
  const { locale } = useI18n();

  const tableEl = (
    <div
      className="table-scroll"
      role="region"
      aria-label="Cảnh báo dòng tiền AML"
      tabIndex={0}
    >
      <table className="ledger-table">
        <thead>
          <tr>
            <th scope="col">Sao kê</th>
            <th scope="col">Cửa hàng</th>
            <th scope="col">Phân loại</th>
            <th scope="col" className="num">
              Số tiền
            </th>
            <th scope="col">Khuyến nghị</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.statement_line_id}>
              <td>
                <span className="mono" style={{ fontWeight: 600 }} translate="no">
                  {a.statement_line_id}
                </span>
                <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{a.booking_date}</div>
              </td>
              <td>
                <span className="mono" translate="no">
                  {a.merchant_id}
                </span>{" "}
                · {a.merchant_name}
              </td>
              <td>
                <span className={`prio-badge ${a.aml_risk === "high" ? "prio-P1" : "prio-P2"}`}>
                  {a.category_vi}
                </span>
              </td>
              <td className="num mono" style={{ fontWeight: 600 }}>
                {formatVnd(a.amount_vnd, locale)}
              </td>
              <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>{a.advisory_vi}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (embedded) return tableEl;
  return <section className="ledger-sheet">{tableEl}</section>;
}

import { useI18n } from "../../../providers/I18nProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { PortfolioOverview } from "../types";

export function AmlSignalsTable({ items }: { items: PortfolioOverview["aml_alerts"] }) {
  const { locale } = useI18n();

  return (
    <section className="ledger-sheet">
      <div className="ledger-toolbar">
        <strong>
          Cảnh báo Dòng tiền Phi Bán hàng & Nạp vốn Trộn lẫn ({items.length} bút toán sao kê)
        </strong>
      </div>
      <div
        className="table-scroll"
        role="region"
        aria-label="Cảnh báo dòng tiền AML"
        tabIndex={0}
      >
        <table className="ledger-table">
          <thead>
            <tr>
              <th scope="col">Mã sao kê & Ngày</th>
              <th scope="col">Cửa hàng</th>
              <th scope="col">Phân loại dòng tiền</th>
              <th scope="col" className="num">
                Số tiền VND
              </th>
              <th scope="col">Khuyến nghị tách tài khoản VPBank NEOBiz</th>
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
    </section>
  );
}

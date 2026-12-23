import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { trNonSalesAdvisory, trNonSalesCategory } from "../../../shared/i18n/domainLabels";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { PortfolioOverview } from "../types";

export function AmlSignalsTable({
  items,
  embedded = false,
}: {
  items: PortfolioOverview["aml_alerts"];
  embedded?: boolean;
}) {
  const { locale } = useI18n();
  const vi = locale === "vi";
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");
  const sortedItems = [...items].sort((a, b) =>
    sortDir === "descending" ? b.amount_vnd - a.amount_vnd : a.amount_vnd - b.amount_vnd,
  );

  const tableEl = (
    <div
      className="table-scroll"
      role="region"
      aria-label={vi ? "Cảnh báo dòng tiền AML" : "Non-sales cashflow & AML signals"}
      tabIndex={0}
    >
      <table className="ledger-table">
        <thead>
          <tr>
            <th scope="col">{vi ? "Sao kê" : "Statement"}</th>
            <th scope="col">{vi ? "Cửa hàng" : "Merchant"}</th>
            <th scope="col">{vi ? "Phân loại" : "Category"}</th>
            <SortHeader
              label={vi ? "Số tiền" : "Amount"}
              numeric
              direction={sortDir}
              onToggle={() =>
                setSortDir((d) => (d === "descending" ? "ascending" : "descending"))
              }
            />
            <th scope="col">{vi ? "Khuyến nghị" : "Advisory"}</th>
          </tr>
        </thead>
        <tbody>
          {sortedItems.map((a) => (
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
                  {trNonSalesCategory(a, locale)}
                </span>
              </td>
              <td className="num mono" style={{ fontWeight: 600 }}>
                {formatVnd(a.amount_vnd, locale)}
              </td>
              <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                {trNonSalesAdvisory(a, locale).replace(/\s*—\s*/g, " · ") ||
                  (vi
                    ? a.description
                    : a.description_en?.replace(/\s*—\s*/g, " · ") || "")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (embedded) return tableEl;
  return <section className="ledger-sheet">{tableEl}</section>;
}

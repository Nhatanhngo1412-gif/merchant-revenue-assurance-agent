import { useI18n } from "../../../providers/I18nProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { WorkspaceResponse } from "../types";

export function LedgerSummaryStrip({ data }: { data: WorkspaceResponse }) {
  const { locale, t } = useI18n();
  const { kpis } = data;

  return (
    <section className="summary-strip" aria-label="Tổng hợp số liệu sổ cái">
      <div className="summary-cell">
        <span className="summary-label">{t("kpiTotalOrders")}</span>
        <span className="summary-value">
          {kpis.total_orders} {locale === "vi" ? "đơn" : "orders"}
        </span>
        <span className="summary-meta">GMV {formatVnd(kpis.gmv_vnd, locale)}</span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiOpenExposure")}</span>
        <span className="summary-value danger">
          {formatVnd(kpis.open_exposure_abs_vnd, locale)}
        </span>
        <span className="summary-meta">
          {kpis.exception_orders} ngoại lệ ({kpis.p0_count} P0 · {kpis.p1_count} P1)
        </span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiCleanOrWait")}</span>
        <span className="summary-value brand">{kpis.matched_orders}</span>
        <span className="summary-meta">
          Thực nhận {formatVnd(kpis.actual_received_vnd, locale)}
        </span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiBenchmark")}</span>
        <span className="summary-value">{kpis.match_rate_pct}%</span>
        <span className="summary-meta">T+2 Practice 50/50 · COD 145/145</span>
      </div>
    </section>
  );
}

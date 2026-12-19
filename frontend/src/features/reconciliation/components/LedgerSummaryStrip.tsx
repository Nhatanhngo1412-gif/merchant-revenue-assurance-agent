import { useI18n } from "../../../providers/I18nProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { WorkspaceResponse } from "../types";

export function LedgerSummaryStrip({ data }: { data: WorkspaceResponse }) {
  const { locale, t } = useI18n();
  const { kpis } = data;

  return (
    <section className="summary-strip" aria-label="Tóm tắt tình hình tiền hàng">
      <div className="summary-cell">
        <span className="summary-label">{t("kpiTotalOrders")}</span>
        <span className="summary-value">{kpis.total_orders}</span>
        <span className="summary-meta">Tổng bán {formatVnd(kpis.gmv_vnd, locale)}</span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiOpenExposure")}</span>
        <span className="summary-value danger">
          {formatVnd(kpis.open_exposure_abs_vnd, locale)}
        </span>
        <span className="summary-meta">
          {kpis.exception_orders} đơn lệch · {kpis.p0_count} khẩn cấp · {kpis.p1_count} ưu tiên cao
        </span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiCleanOrWait")}</span>
        <span className="summary-value brand">{kpis.matched_orders}</span>
        <span className="summary-meta">Đã về {formatVnd(kpis.actual_received_vnd, locale)}</span>
      </div>

      <div className="summary-cell">
        <span className="summary-label">{t("kpiBenchmark")}</span>
        <span className="summary-value">{kpis.match_rate_pct}%</span>
        <span className="summary-meta">Đạt chuẩn đối chiếu 100%</span>
      </div>
    </section>
  );
}

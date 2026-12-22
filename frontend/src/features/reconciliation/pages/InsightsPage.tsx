import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { useWorkbench } from "../../../providers/WorkbenchProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { MerchantInsightsPanel } from "../components/MerchantInsightsPanel";
import { useMerchantWorkspace } from "../hooks";

export function InsightsPage() {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const { session } = useSession();
  const { bottomTab, setBottomTab } = useWorkbench();
  const workspaceQuery = useMerchantWorkspace(session.merchantId, {});
  const ws = workspaceQuery.data;

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("insightsTitle")}</h1>
          <span className="meta-tag">
            <strong>{ws?.merchant.merchant_name ?? session.merchantId}</strong>
          </span>
        </div>
        <Link to="/" className="btn btn-sm btn-has-icon">
          <ArrowLeft size={13} aria-hidden="true" />
          {vi ? "Về Đối soát" : "Back to Reconciliation"}
        </Link>
      </div>

      {ws ? (
        <>
          <section
            className="summary-strip"
            aria-label={vi ? "Tổng quan hiệu quả kênh bán" : "Channel performance overview"}
          >
            <div className="summary-cell">
              <div className="summary-label">{vi ? "Tỷ lệ khớp" : "Match Rate"}</div>
              <div className="summary-value tabular">{ws.kpis.match_rate_pct}%</div>
              <div className="summary-meta tabular">
                {ws.kpis.matched_orders}/{ws.kpis.total_orders} {vi ? "đơn" : "orders"}
              </div>
            </div>
            <div className="summary-cell">
              <div className="summary-label">{vi ? "Phí thực tế TB" : "Avg Effective Fee"}</div>
              <div className="summary-value tabular">{ws.kpis.effective_fee_pct ?? "0.00"}%</div>
              <div className="summary-meta mono">
                {formatVnd(ws.kpis.total_deductions_vnd ?? 0, locale)}
              </div>
            </div>
            <div className="summary-cell">
              <div className="summary-label">{vi ? "Tốc độ tiền về" : "Payout Speed"}</div>
              <div className="summary-value tabular">
                {ws.kpis.avg_settlement_days !== null && ws.kpis.avg_settlement_days !== undefined
                  ? vi
                    ? `${ws.kpis.avg_settlement_days} ngày`
                    : `${ws.kpis.avg_settlement_days} days`
                  : "-"}
              </div>
            </div>
            <div className="summary-cell">
              <div className="summary-label">{t("kpiOpenExposure")}</div>
              <div
                className="summary-value mono"
                style={{
                  color:
                    ws.kpis.open_exposure_abs_vnd > 0
                      ? "var(--prio-p0-fg)"
                      : "var(--brand-primary)",
                }}
              >
                {formatVnd(ws.kpis.open_exposure_abs_vnd, locale)}
              </div>
              <div className="summary-meta tabular">
                {vi
                  ? `${ws.kpis.exception_orders} đơn lệch`
                  : `${ws.kpis.exception_orders} exceptions`}
              </div>
            </div>
          </section>

          <MerchantInsightsPanel
            workspace={ws}
            activeTab={bottomTab}
            onChangeTab={setBottomTab}
            locale={locale}
          />
        </>
      ) : (
        <section className="section-block">
          <p style={{ margin: 0, color: "var(--fg-secondary)", fontSize: 13 }}>
            {vi
              ? `Đang tải số liệu phân tích kênh cho cửa hàng ${session.merchantId}…`
              : `Loading channel analytics for store ${session.merchantId}…`}
          </p>
        </section>
      )}
    </>
  );
}

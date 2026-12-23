import { Lock, ShieldAlert, Unlock } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { trIndustry, trVpbankProductLabel } from "../../../shared/i18n/domainLabels";
import { attemptUnauthorizedRmConsentToggle } from "../api";
import { AmlSignalsTable } from "../components/AmlSignalsTable";
import { usePortfolioOverview } from "../hooks";

export function PortfolioPage() {
  const navigate = useNavigate();
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const { session, switchMerchant, switchRole } = useSession();
  const canView = session.role === "bank_rm" || session.role === "ops_auditor";
  const portfolioQuery = usePortfolioOverview(canView);
  const [viewTab, setViewTab] = useState<"merchants" | "aml">("merchants");
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);

  const handleTestRmConsentBlock = async () => {
    try {
      await attemptUnauthorizedRmConsentToggle("MCH-018");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSecurityBanner(`[BR-09 · HTTP ${err.status}] ${err.message}`);
      }
    }
  };

  if (!canView) {
    return (
      <section className="section-block">
        <h1 className="page-title">{t("portfolioTitle")}</h1>
        <p style={{ margin: 0, color: "var(--fg-secondary)", fontSize: 13 }}>
          {vi ? (
            <>
              Mục này chỉ mở cho <strong>Chuyên viên ngân hàng VPBank</strong> hoặc{" "}
              <strong>Kiểm toán viên</strong> để bảo mật riêng tư từng cửa hàng.
            </>
          ) : (
            <>
              Restricted to <strong>VPBank Relationship Managers</strong> and{" "}
              <strong>Operations Auditors</strong> to protect individual store privacy.
            </>
          )}
        </p>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => switchRole("bank_rm")}
          >
            {vi ? "Đổi sang Chuyên viên VPBank" : "Switch to VPBank RM"}
          </button>
        </div>
      </section>
    );
  }

  const data = portfolioQuery.data;

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("portfolioTitle")}</h1>
          <span className="meta-tag">{vi ? "2.400 đơn mẫu" : "2,400 sample orders"}</span>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-has-icon"
          onClick={() => void handleTestRmConsentBlock()}
        >
          <ShieldAlert size={13} aria-hidden="true" />
          {vi
            ? "Thử tự bật quyền chia sẻ (sẽ bị chặn)"
            : "Test Unauthorized Consent Toggle (Blocked)"}
        </button>
      </div>

      {securityBanner ? (
        <div className="banner error" role="alert">
          <span>{securityBanner.replace(/\s*—\s*/g, " · ")}</span>
        </div>
      ) : null}

      {data ? (
        <>
          <section className="summary-strip">
            <div className="summary-cell">
              <span className="summary-label">{vi ? "Cửa hàng" : "Merchants"}</span>
              <span className="summary-value">{data.totals.merchant_count}</span>
              <span className="summary-meta tabular">
                {data.totals.total_orders} {vi ? "đơn" : "orders"}
              </span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">{vi ? "Tổng doanh số" : "Total GMV"}</span>
              <span className="summary-value">{formatVnd(data.totals.total_gmv_vnd, locale)}</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">
                {vi ? "Tiền lệch phát hiện" : "Detected Variance"}
              </span>
              <span className="summary-value danger">
                {formatVnd(data.totals.total_leakage_vnd, locale)}
              </span>
              <span className="summary-meta tabular">
                {vi
                  ? `${data.totals.total_exceptions} đơn lệch`
                  : `${data.totals.total_exceptions} exceptions`}
              </span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">
                {vi ? "Chia sẻ vay vốn" : "Lending Opt-In"}
              </span>
              <span className="summary-value brand">
                {data.totals.consented_lending_count}/{data.totals.merchant_count}
              </span>
              <span className="summary-meta tabular">
                {vi
                  ? `${data.totals.aml_alert_count} ngoài bán hàng`
                  : `${data.totals.aml_alert_count} non-sales`}
              </span>
            </div>
          </section>

          <section className="ledger-sheet">
            <div className="ledger-toolbar">
              <div
                className="seg-tabs"
                role="tablist"
                aria-label={vi ? "Chế độ xem danh mục" : "Portfolio views"}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewTab === "merchants"}
                  className={`seg-tab${viewTab === "merchants" ? " is-active" : ""}`}
                  onClick={() => setViewTab("merchants")}
                >
                  {vi ? "Danh sách 40 cửa hàng" : "40-Store Directory"}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewTab === "aml"}
                  className={`seg-tab${viewTab === "aml" ? " is-active" : ""}`}
                  onClick={() => setViewTab("aml")}
                >
                  {vi
                    ? `Giao dịch ngoài bán hàng (${data.aml_alerts.length})`
                    : `Non-Sales Signals (${data.aml_alerts.length})`}
                </button>
              </div>
            </div>

            {viewTab === "merchants" ? (
              <div
                className="table-scroll"
                role="region"
                aria-label={vi ? "Danh mục 40 cửa hàng SME" : "40 SME store portfolio"}
                tabIndex={0}
              >
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">{vi ? "Cửa hàng" : "Merchant"}</th>
                      <th scope="col">{vi ? "Ngành" : "Industry & City"}</th>
                      <th scope="col" className="num">
                        {vi ? "Khớp" : "Match Rate"}
                      </th>
                      <SortHeader
                        label={vi ? "Tiền lệch" : "Open Variance"}
                        numeric
                        direction={sortDir}
                        onToggle={() =>
                          setSortDir((d) => (d === "descending" ? "ascending" : "descending"))
                        }
                      />
                      <th scope="col">{vi ? "Gợi ý dịch vụ" : "Suggested Solution"}</th>
                      <th scope="col" className="num">
                        {vi ? "Doanh thu vay vốn (Roadmap)" : "Verified Revenue (Roadmap)"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.merchants]
                      .sort((a, b) =>
                        sortDir === "descending"
                          ? b.open_exposure_abs_vnd - a.open_exposure_abs_vnd
                          : a.open_exposure_abs_vnd - b.open_exposure_abs_vnd,
                      )
                      .map((m) => (
                        <tr key={m.merchant_id}>
                          <td>
                            <button
                              type="button"
                              className="row-id-btn"
                              title={
                                vi
                                  ? `Mở phân tích & sổ đối soát của ${m.merchant_name}`
                                  : `Open analytics & ledger for ${m.merchant_name}`
                              }
                              onClick={() => {
                                switchMerchant(m.merchant_id);
                                navigate("/insights");
                              }}
                            >
                              <span className="mono" translate="no">
                                {m.merchant_id}
                              </span>{" "}
                              · {m.merchant_name}
                            </button>
                          </td>
                          <td>
                            {trIndustry(m.industry_name, locale)} · {m.city}
                          </td>
                          <td className="num tabular">{m.match_rate_pct}%</td>
                          <td
                            className="num mono"
                            style={{ color: "var(--prio-p1-fg)", fontWeight: 600 }}
                          >
                            {formatVnd(m.open_exposure_abs_vnd, locale)}
                          </td>
                          <td style={{ color: "var(--brand-primary)", fontWeight: 500 }}>
                            {trVpbankProductLabel(
                              m.top_vpbank_product,
                              m.top_vpbank_product_en,
                              locale,
                            ).replace(/\s*—\s*/g, " · ")}
                          </td>
                          <td className="num">
                            {m.sme_lending_locked || m.verified_revenue_vnd === null ? (
                              <span className="prio-badge prio-P2">
                                <Lock size={12} aria-hidden="true" />
                                {vi ? "Chưa mở chia sẻ" : "Consent locked"}
                              </span>
                            ) : (
                              <span className="prio-badge prio-P4">
                                <Unlock size={12} aria-hidden="true" />
                                <span className="mono">
                                  {formatVnd(m.verified_revenue_vnd, locale)}
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <AmlSignalsTable items={data.aml_alerts} embedded />
            )}
          </section>
        </>
      ) : null}
    </>
  );
}

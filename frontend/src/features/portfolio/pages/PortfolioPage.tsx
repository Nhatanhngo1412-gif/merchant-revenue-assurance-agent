import { Lock, ShieldAlert, Unlock } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { attemptUnauthorizedRmConsentToggle } from "../api";
import { AmlSignalsTable } from "../components/AmlSignalsTable";
import { usePortfolioOverview } from "../hooks";

export function PortfolioPage() {
  const navigate = useNavigate();
  const { locale, t } = useI18n();
  const { session, switchMerchant, switchRole } = useSession();
  const canView = session.role === "bank_rm" || session.role === "ops_auditor";
  const portfolioQuery = usePortfolioOverview(canView);
  const [viewTab, setViewTab] = useState<"merchants" | "aml">("merchants");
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
          Mục này chỉ mở cho <strong>Chuyên viên ngân hàng VPBank</strong> hoặc{" "}
          <strong>Kiểm toán viên</strong> để bảo mật riêng tư từng cửa hàng.
        </p>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => switchRole("bank_rm")}
          >
            Đổi sang Chuyên viên VPBank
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
          <span className="meta-tag">2.400 đơn mẫu</span>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-has-icon"
          onClick={() => void handleTestRmConsentBlock()}
        >
          <ShieldAlert size={13} aria-hidden="true" />
          Thử tự bật quyền chia sẻ (sẽ bị chặn)
        </button>
      </div>

      {securityBanner ? (
        <div className="banner error" role="alert">
          <span>{securityBanner}</span>
        </div>
      ) : null}

      {data ? (
        <>
          <section className="summary-strip">
            <div className="summary-cell">
              <span className="summary-label">Cửa hàng</span>
              <span className="summary-value">{data.totals.merchant_count}</span>
              <span className="summary-meta">{data.totals.total_orders} đơn</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Tổng doanh số</span>
              <span className="summary-value">{formatVnd(data.totals.total_gmv_vnd, locale)}</span>
              <span className="summary-meta">Doanh nghiệp nhỏ & Hộ kinh doanh</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Tiền lệch phát hiện</span>
              <span className="summary-value danger">
                {formatVnd(data.totals.total_leakage_vnd, locale)}
              </span>
              <span className="summary-meta">{data.totals.total_exceptions} đơn cần soát</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Mở chia sẻ vay vốn (Roadmap)</span>
              <span className="summary-value brand">
                {data.totals.consented_lending_count}/{data.totals.merchant_count}
              </span>
              <span className="summary-meta">{data.totals.aml_alert_count} giao dịch cần lưu ý</span>
            </div>
          </section>

          <section className="ledger-sheet">
            <div className="ledger-toolbar">
              <div className="seg-tabs" role="tablist" aria-label="Chế độ xem danh mục">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewTab === "merchants"}
                  className={`seg-tab${viewTab === "merchants" ? " is-active" : ""}`}
                  onClick={() => setViewTab("merchants")}
                >
                  Danh sách 40 cửa hàng
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewTab === "aml"}
                  className={`seg-tab${viewTab === "aml" ? " is-active" : ""}`}
                  onClick={() => setViewTab("aml")}
                >
                  Giao dịch ngoài bán hàng ({data.aml_alerts.length})
                </button>
              </div>
            </div>

            {viewTab === "merchants" ? (
              <div
                className="table-scroll"
                role="region"
                aria-label="Danh mục 40 cửa hàng SME"
                tabIndex={0}
              >
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Cửa hàng</th>
                      <th scope="col">Ngành</th>
                      <th scope="col" className="num">
                        Khớp
                      </th>
                      <th scope="col" className="num">
                        Tiền lệch
                      </th>
                      <th scope="col">Gợi ý dịch vụ</th>
                      <th scope="col" className="num">
                        Doanh thu vay vốn (Roadmap)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.merchants.map((m) => (
                      <tr
                        key={m.merchant_id}
                        style={{ cursor: "pointer" }}
                        title={`Mở phân tích & sổ đối soát của ${m.merchant_name}`}
                        onClick={() => {
                          switchMerchant(m.merchant_id);
                          navigate("/insights");
                        }}
                      >
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                            <span style={{ fontWeight: 600 }}>
                              <span className="mono" translate="no">
                                {m.merchant_id}
                              </span>{" "}
                              · {m.merchant_name}
                            </span>
                            <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }} translate="no">
                              {m.bank_name} {m.account_masked}
                            </span>
                          </div>
                        </td>
                        <td>
                          {m.industry_name} · {m.city}
                        </td>
                        <td className="num tabular">{m.match_rate_pct}%</td>
                        <td
                          className="num mono"
                          style={{ color: "var(--prio-p1-fg)", fontWeight: 600 }}
                        >
                          {formatVnd(m.open_exposure_abs_vnd, locale)}
                        </td>
                        <td style={{ color: "var(--brand-primary)", fontWeight: 500 }}>
                          {m.top_vpbank_product}
                        </td>
                        <td className="num">
                          {m.sme_lending_locked || m.verified_revenue_vnd === null ? (
                            <span className="prio-badge prio-P2">
                              <Lock size={12} aria-hidden="true" />
                              Chưa mở chia sẻ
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

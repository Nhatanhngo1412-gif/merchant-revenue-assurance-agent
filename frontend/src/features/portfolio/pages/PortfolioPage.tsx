import { Lock, ShieldAlert, Unlock } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { attemptUnauthorizedRmConsentToggle } from "../api";
import { AmlSignalsTable } from "../components/AmlSignalsTable";
import { usePortfolioOverview } from "../hooks";

export function PortfolioPage() {
  const { locale, t } = useI18n();
  const { session, switchRole } = useSession();
  const canView = session.role === "bank_rm" || session.role === "ops_auditor";
  const portfolioQuery = usePortfolioOverview(canView);
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);

  const handleTestRmConsentBlock = async () => {
    try {
      await attemptUnauthorizedRmConsentToggle("MCH-018");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSecurityBanner(`[Kiểm chứng BR-09 thành công · HTTP ${err.status}] ${err.message}`);
      }
    }
  };

  if (!canView) {
    return (
      <section className="section-block">
        <h1 className="page-title">{t("portfolioTitle")}</h1>
        <p className="page-subtitle">
          Phân hệ danh mục 40 cửa hàng chỉ dành cho <strong>Chuyên viên QHKH VPBank</strong> hoặc{" "}
          <strong>Kiểm toán nội bộ</strong> (ngăn chặn Merchant xem dữ liệu cửa hàng khác theo
          BR-08).
        </p>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => switchRole("bank_rm")}
          >
            Chuyển sang vai trò Chuyên viên QHKH VPBank (bank_rm)
          </button>
        </div>
      </section>
    );
  }

  const data = portfolioQuery.data;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("portfolioTitle")}</h1>
          <p className="page-subtitle">{t("portfolioSubtitle")}</p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-has-icon"
          onClick={() => void handleTestRmConsentBlock()}
        >
          <ShieldAlert size={14} aria-hidden="true" />
          Thử tự bật Consent từ cổng RM (Chặn HTTP 403)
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
              <span className="summary-label">Quy mô danh mục</span>
              <span className="summary-value">{data.totals.merchant_count} cửa hàng</span>
              <span className="summary-meta">{data.totals.total_orders} đơn hàng chuẩn</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Tổng GMV toàn danh mục</span>
              <span className="summary-value">{formatVnd(data.totals.total_gmv_vnd, locale)}</span>
              <span className="summary-meta">40 Merchant SME & Hộ kinh doanh</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Tổng rò rỉ doanh thu phát hiện</span>
              <span className="summary-value danger">
                {formatVnd(data.totals.total_leakage_vnd, locale)}
              </span>
              <span className="summary-meta">{data.totals.total_exceptions} đơn ngoại lệ</span>
            </div>
            <div className="summary-cell">
              <span className="summary-label">Consent Vay SME & Tín hiệu AML</span>
              <span className="summary-value brand">
                {data.totals.consented_lending_count} / {data.totals.merchant_count} mở khóa
              </span>
              <span className="summary-meta">
                {data.totals.aml_alert_count} dòng tiền cá nhân/nạp vốn trộn lẫn
              </span>
            </div>
          </section>

          <section className="ledger-sheet">
            <div className="ledger-toolbar">
              <strong>Danh sách 40 Cửa hàng & Trạng thái Doanh thu Xét vay SME</strong>
            </div>
            <div
              className="table-scroll"
              role="region"
              aria-label="Danh mục 40 cửa hàng SME"
              tabIndex={0}
            >
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Mã & Tên cửa hàng</th>
                    <th scope="col">Ngành & Khu vực</th>
                    <th scope="col" className="num">
                      Đơn / Tỷ lệ khớp
                    </th>
                    <th scope="col" className="num">
                      Rò rỉ phát hiện
                    </th>
                    <th scope="col">Gợi ý Giải pháp VPBank</th>
                    <th scope="col" className="num">
                      Doanh thu Xác thực Vay SME
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.merchants.map((m) => (
                    <tr key={m.merchant_id}>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontWeight: 600 }}>
                            <span className="mono" translate="no">
                              {m.merchant_id}
                            </span>{" "}
                            · {m.merchant_name}
                          </span>
                          <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                            {m.business_type_vi} · {m.bank_name}{" "}
                            <span className="mono" translate="no">
                              {m.account_masked}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td>
                        {m.industry_name} · {m.city}
                      </td>
                      <td className="num tabular">
                        {m.total_orders} đơn ({m.match_rate_pct}%)
                      </td>
                      <td className="num mono" style={{ color: "var(--prio-p1-fg)", fontWeight: 600 }}>
                        {formatVnd(m.open_exposure_abs_vnd, locale)}
                      </td>
                      <td style={{ color: "var(--brand-primary)", fontWeight: 500 }}>
                        {m.top_vpbank_product}
                      </td>
                      <td className="num">
                        {m.sme_lending_locked || m.verified_revenue_vnd === null ? (
                          <span className="prio-badge prio-P2">
                            <Lock size={12} aria-hidden="true" />
                            Đã khóa (Chờ Chủ quán cấp)
                          </span>
                        ) : (
                          <span className="prio-badge prio-P4">
                            <Unlock size={12} aria-hidden="true" />
                            <span className="mono">{formatVnd(m.verified_revenue_vnd, locale)}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <AmlSignalsTable items={data.aml_alerts} />
        </>
      ) : null}
    </>
  );
}

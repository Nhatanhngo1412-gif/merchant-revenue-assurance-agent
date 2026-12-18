import { Search } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { InvestigationDrawer } from "../../investigation/components/InvestigationDrawer";
import { LedgerSummaryStrip } from "../components/LedgerSummaryStrip";
import { useMerchantWorkspace } from "../hooks";

export function ReconciliationPage() {
  const { locale, t } = useI18n();
  const { session, switchMerchant } = useSession();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("");
  const [channelGroup, setChannelGroup] = useState("");
  const [onlyExceptions, setOnlyExceptions] = useState(false);
  const [sortAsc, setSortAsc] = useState(false);
  const [channelSortAsc, setChannelSortAsc] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);

  const workspaceQuery = useMerchantWorkspace(session.merchantId, {
    onlyExceptions,
    priority: priority || undefined,
    channelGroup: channelGroup || undefined,
    query: query || undefined,
  });

  const data = workspaceQuery.data;

  const handleOpenGoldenCase = (targetMerchantId: string, orderId: string) => {
    if (targetMerchantId !== session.merchantId) {
      switchMerchant(targetMerchantId);
    }
    setActiveOrderId(orderId);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("ledgerTitle")}</h1>
          <p className="page-subtitle">
            {data
              ? `${data.merchant.merchant_name} (${data.merchant.merchant_id}) · ${data.merchant.business_type_vi} · ${data.merchant.bank_name} ${data.merchant.account_masked} · Ngày chốt ${data.as_of_date}`
              : t("ledgerSubtitle")}
          </p>
        </div>
      </div>

      {workspaceQuery.isError ? (
        <div className="banner error" role="alert">
          <span>
            {workspaceQuery.error instanceof ApiClientError
              ? workspaceQuery.error.message
              : "Không thể tải sổ cái đối soát."}
          </span>
        </div>
      ) : null}

      {data ? <LedgerSummaryStrip data={data} /> : null}

      <section className="ledger-sheet" aria-label="Bảng sổ cái đối soát đơn hàng">
        {data ? (
          <div className="golden-bar">
            <span className="golden-bar-label">{t("goldenLabel")}</span>
            {data.golden_orders.map((g) => (
              <button
                key={g.order_id}
                type="button"
                className="btn btn-chip"
                onClick={() => handleOpenGoldenCase(g.merchant_id, g.order_id)}
              >
                <span className="mono" translate="no" style={{ fontWeight: 600 }}>
                  {g.order_id}
                </span>
                <span>· {locale === "vi" ? g.label_vi : g.label_en}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="ledger-toolbar">
          <div className="filter-group">
            <input
              type="search"
              id="order-ref-search"
              className="input"
              style={{ width: 270 }}
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
            />

            <select
              className="select"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              aria-label={t("allPriorities")}
            >
              <option value="">{t("allPriorities")}</option>
              <option value="P0">P0 · Tiền khách hàng (24h)</option>
              <option value="P1">P1 · Thất thoát COD / Tiền mặt</option>
              <option value="P2">P2 · Lệch phí / Đối tác giữ</option>
              <option value="P3">P3 · Lệch sổ sách nội bộ</option>
              <option value="P4">P4 · Khớp / Trong hạn Cut-off</option>
            </select>

            <select
              className="select"
              value={channelGroup}
              onChange={(e) => setChannelGroup(e.target.value)}
              aria-label={t("allChannels")}
            >
              <option value="">{t("allChannels")}</option>
              <option value="cod">COD (Giao vận)</option>
              <option value="vietqr_transfer">VietQR & Chuyển khoản</option>
              <option value="card">Thẻ POS / Web</option>
              <option value="ewallet">Ví điện tử</option>
              <option value="marketplace">Sàn TMĐT</option>
              <option value="cash">Tiền mặt tại quầy</option>
            </select>
          </div>

          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={onlyExceptions}
              onChange={(e) => setOnlyExceptions(e.target.checked)}
            />
            {t("onlyExceptions")}
          </label>
        </div>

        <div
          className="table-scroll"
          role="region"
          aria-label="Bảng đối soát đơn hàng"
          tabIndex={0}
        >
          <table className="ledger-table">
            <thead>
              <tr>
                <th scope="col">{t("colOrder")}</th>
                <th scope="col">{t("colChannel")}</th>
                <th scope="col" aria-sort={sortAsc ? "ascending" : "descending"}>
                  <button
                    type="button"
                    className="th-sort-btn"
                    onClick={() => setSortAsc((v) => !v)}
                  >
                    {t("colStatus")} {sortAsc ? "↑" : "↓"}
                  </button>
                </th>
                <th scope="col" className="num">
                  {t("colExpected")}
                </th>
                <th scope="col" className="num">
                  {t("colActual")}
                </th>
                <th scope="col" className="num">
                  {t("colExposure")}
                </th>
                <th scope="col">{t("colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {data && data.orders.length > 0 ? (
                (sortAsc ? [...data.orders].reverse() : data.orders).map((row) => (
                  <tr key={row.order_id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="mono" style={{ fontWeight: 600 }} translate="no">
                          {row.order_id}
                        </span>
                        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          {row.order_time.slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{ fontWeight: 500 }}>{row.provider_code}</span>
                        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          {row.channel_group_vi} ·{" "}
                          <span className="mono" translate="no">
                            {row.channel_order_ref}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <div>
                          <PriorityBadge
                            priority={row.priority}
                            label={row.root_cause_name_vi}
                          />
                        </div>
                        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          <span className="mono" translate="no">
                            {row.root_cause_code}
                          </span>
                          {row.overdue_days > 0 ? ` · Quá hạn ${row.overdue_days} ngày` : ""}
                          {row.requires_two_approvers ? " · 2 cấp duyệt" : ""}
                        </span>
                      </div>
                    </td>
                    <td className="num mono">{formatVnd(row.contractual_net_vnd, locale)}</td>
                    <td className="num mono">{formatVnd(row.actual_received_vnd, locale)}</td>
                    <td
                      className="num mono"
                      style={{
                        fontWeight: 600,
                        color: row.is_exception ? "var(--prio-p0-fg)" : "var(--brand-primary)",
                      }}
                    >
                      {formatSignedExposureVnd(row.open_exposure_vnd, locale)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-has-icon"
                        onClick={() => setActiveOrderId(row.order_id)}
                      >
                        <Search size={13} aria-hidden="true" />
                        {t("btnInvestigate")}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 28 }}>
                    {workspaceQuery.isLoading
                      ? "Đang tải sổ cái đối soát…"
                      : "Không có đơn hàng nào khớp bộ lọc hiện tại."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {data ? (
        <div className="split-grid">
          <section className="ledger-sheet">
            <div className="ledger-toolbar">
              <strong>Hiệu quả 6 Nhóm Kênh Thu Tiền</strong>
            </div>
            <div
              className="table-scroll"
              role="region"
              aria-label="Bảng hiệu quả 6 nhóm kênh thu tiền"
              tabIndex={0}
            >
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Kênh thu</th>
                    <th scope="col" className="num">
                      Số đơn
                    </th>
                    <th scope="col" className="num">
                      Phải nhận
                    </th>
                    <th
                      scope="col"
                      className="num"
                      aria-sort={channelSortAsc ? "ascending" : "descending"}
                    >
                      <button
                        type="button"
                        className="th-sort-btn"
                        onClick={() => setChannelSortAsc((v) => !v)}
                      >
                        Rò rỉ / Chênh lệch {channelSortAsc ? "↑" : "↓"}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.channels_6]
                    .sort((a, b) =>
                      channelSortAsc ? a.leakage_vnd - b.leakage_vnd : b.leakage_vnd - a.leakage_vnd,
                    )
                    .map((ch) => (
                    <tr key={ch.key}>
                      <td>{ch.label}</td>
                      <td className="num tabular">
                        {ch.orders} ({ch.exceptions} lệch)
                      </td>
                      <td className="num mono">{formatVnd(ch.expected_vnd, locale)}</td>
                      <td
                        className="num mono"
                        style={{
                          color:
                            ch.leakage_vnd > 0 ? "var(--prio-p1-fg)" : "var(--fg-secondary)",
                        }}
                      >
                        {formatVnd(ch.leakage_vnd, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="section-block">
            <h2 className="section-title">Tư vấn Kênh Thu Hộ (Market-First & VPBank Fit)</h2>
            {data.vpbank_fit.map((rec) => (
              <div
                key={rec.product}
                style={{
                  paddingBottom: 10,
                  borderBottom: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ color: "var(--brand-primary)" }}>{rec.product}</strong>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-secondary)" }}>
                    Ưu tiên: {rec.priority}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13 }}>{rec.market_best_vi}</p>
                <p style={{ margin: 0, fontSize: 13, color: "var(--fg-secondary)" }}>
                  {rec.vpbank_closest_vi}
                </p>
                <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{rec.fee_note}</span>
              </div>
            ))}
          </section>
        </div>
      ) : null}

      <InvestigationDrawer
        merchantId={session.merchantId}
        orderId={activeOrderId}
        onClose={() => setActiveOrderId(null)}
      />
    </>
  );
}

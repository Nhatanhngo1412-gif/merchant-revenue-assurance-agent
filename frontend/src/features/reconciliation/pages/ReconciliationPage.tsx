import { ArrowUpRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { CustomSelect, SelectOption } from "../../../shared/ui/CustomSelect";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { InvestigationDrawer } from "../../investigation/components/InvestigationDrawer";
import { GuidedExcelWorkbench } from "../components/GuidedExcelWorkbench";
import { LedgerSummaryStrip } from "../components/LedgerSummaryStrip";
import { useMerchantWorkspace } from "../hooks";

const SHORT_GOLDEN_VI: Record<string, string> = {
  "ORD-00047": "Trễ tiền thu hộ",
  "ORD-00373": "Thu trùng tiền khách",
  "ORD-02186": "Sau 17h · Đang chờ",
  "ORD-00412": "Bị trừ vượt phí",
  "ORD-00509": "Lệch sổ kế toán",
};

export function ReconciliationPage() {
  const { locale, t } = useI18n();
  const { session, switchMerchant } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<"guided" | "btc">(() =>
    searchParams.get("mode") === "btc" ? "btc" : "guided",
  );
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("");
  const [channelGroup, setChannelGroup] = useState("");
  const [onlyExceptions, setOnlyExceptions] = useState(false);
  const [sortAsc, setSortAsc] = useState(false);
  const [channelSortAsc, setChannelSortAsc] = useState(false);
  const [bottomTab, setBottomTab] = useState<"channels" | "vpbank">("channels");
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);

  const handleChangeViewMode = (nextMode: "guided" | "btc") => {
    setViewMode(nextMode);
    if (nextMode === "btc") {
      setSearchParams({ mode: "btc" }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const workspaceQuery = useMerchantWorkspace(session.merchantId, {
    onlyExceptions,
    priority: priority || undefined,
    channelGroup: channelGroup || undefined,
    query: query || undefined,
  });

  const data = workspaceQuery.data;

  const priorityOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("allPriorities") },
      { value: "P0", label: "Khẩn cấp · Tiền khách hàng" },
      { value: "P1", label: "Ưu tiên cao · Thu hộ & Quầy" },
      { value: "P2", label: "Cần xử lý · Lệch phí đối tác" },
      { value: "P3", label: "Kiểm tra sổ · Ghi nhận nội bộ" },
      { value: "P4", label: "Ổn định · Đã khớp hoặc chờ về" },
    ],
    [t],
  );

  const channelOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("allChannels") },
      { value: "cod", label: "COD Giao vận" },
      { value: "vietqr_transfer", label: "VietQR & CK" },
      { value: "card", label: "Thẻ POS / Web" },
      { value: "ewallet", label: "Ví điện tử" },
      { value: "marketplace", label: "Sàn TMĐT" },
      { value: "cash", label: "Tiền mặt" },
    ],
    [t],
  );

  const handleOpenGoldenCase = (targetMerchantId: string, orderId: string) => {
    if (targetMerchantId !== session.merchantId) {
      switchMerchant(targetMerchantId);
    }
    setActiveOrderId(orderId);
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("ledgerTitle")}</h1>
          {data ? (
            <div className="page-meta-pills">
              <span className="meta-tag">
                <strong>{data.merchant.merchant_name}</strong>
              </span>
              <span className="meta-tag mono" translate="no">
                {data.merchant.bank_name} {data.merchant.account_masked}
              </span>
              <span className="meta-tag tabular">{data.as_of_date}</span>
            </div>
          ) : null}
        </div>

        <div className="seg-tabs" role="tablist" aria-label="Chế độ làm việc đối soát">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "guided"}
            className={`seg-tab${viewMode === "guided" ? " is-active" : ""}`}
            onClick={() => handleChangeViewMode("guided")}
          >
            {t("modeGuidedExcel")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "btc"}
            className={`seg-tab${viewMode === "btc" ? " is-active" : ""}`}
            onClick={() => handleChangeViewMode("btc")}
          >
            {t("modeBtcDataset")}
          </button>
        </div>
      </div>

      {viewMode === "guided" ? (
        <GuidedExcelWorkbench />
      ) : (
        <>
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
                className={`btn btn-chip${activeOrderId === g.order_id ? " is-active" : ""}`}
                onClick={() => handleOpenGoldenCase(g.merchant_id, g.order_id)}
              >
                <span className="mono" translate="no" style={{ fontWeight: 600 }}>
                  {g.order_id}
                </span>
                <span>
                  ·{" "}
                  {locale === "vi"
                    ? (SHORT_GOLDEN_VI[g.order_id] ?? g.label_vi)
                    : g.label_en}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="ledger-toolbar">
          <div className="filter-group">
            <div className="search-input-wrap">
              <Search size={14} aria-hidden="true" className="search-input-icon" />
              <input
                type="search"
                id="order-ref-search"
                className="input input--with-icon"
                style={{ width: 236 }}
                spellCheck={false}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
              />
            </div>

            <CustomSelect
              id="filter-priority"
              value={priority}
              options={priorityOptions}
              onChange={setPriority}
              ariaLabel={t("allPriorities")}
              searchable={false}
              minWidth={164}
            />

            <CustomSelect
              id="filter-channel"
              value={channelGroup}
              options={channelOptions}
              onChange={setChannelGroup}
              ariaLabel={t("allChannels")}
              searchable={false}
              minWidth={150}
            />
          </div>

          <Checkbox
            id="filter-only-exceptions"
            checked={onlyExceptions}
            onChange={setOnlyExceptions}
            label={t("onlyExceptions")}
            pill
          />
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
                <th scope="col" aria-label="Điều tra" />
              </tr>
            </thead>
            <tbody>
              {data && data.orders.length > 0 ? (
                (sortAsc ? [...data.orders].reverse() : data.orders).map((row) => (
                  <tr key={row.order_id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        <button
                          type="button"
                          className="row-id-btn mono"
                          translate="no"
                          onClick={() => setActiveOrderId(row.order_id)}
                        >
                          {row.order_id}
                        </button>
                        <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          {row.order_time.slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        <span style={{ fontWeight: 600 }}>{row.provider_code}</span>
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }} translate="no">
                          {row.channel_order_ref}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <PriorityBadge
                          priority={row.priority}
                          rootCauseCode={row.root_cause_code}
                          label={row.root_cause_name_vi}
                        />
                        {row.is_exception && row.overdue_days > 0 ? (
                          <span className="meta-tag tabular">Trễ {row.overdue_days} ngày</span>
                        ) : null}
                        {row.requires_two_approvers ? (
                          <span className="meta-tag">2 người duyệt</span>
                        ) : null}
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
                    <td className="num">
                      <button
                        type="button"
                        className="btn btn-sm btn-has-icon"
                        onClick={() => setActiveOrderId(row.order_id)}
                      >
                        <ArrowUpRight size={13} aria-hidden="true" />
                        {t("btnInvestigate")}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 28 }}>
                    {workspaceQuery.isLoading ? "Đang tải dữ liệu…" : "Không có đơn khớp bộ lọc."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {data ? (
        <section className="ledger-sheet" aria-label="Phân tích kênh thu & gợi ý VPBank">
          <div className="ledger-toolbar">
            <div className="seg-tabs" role="tablist" aria-label="Chế độ xem phân tích kênh">
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === "channels"}
                className={`seg-tab${bottomTab === "channels" ? " is-active" : ""}`}
                onClick={() => setBottomTab("channels")}
              >
                Theo 6 kênh bán ({data.channels_6.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === "vpbank"}
                className={`seg-tab${bottomTab === "vpbank" ? " is-active" : ""}`}
                onClick={() => setBottomTab("vpbank")}
              >
                Gợi ý dịch vụ VPBank ({data.vpbank_fit.length})
              </button>
            </div>
          </div>

          {bottomTab === "channels" ? (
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
                        Tiền đang lệch {channelSortAsc ? "↑" : "↓"}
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
                        <td style={{ fontWeight: 500 }}>{ch.label}</td>
                        <td className="num tabular">
                          {ch.orders} ({ch.exceptions} lệch)
                        </td>
                        <td className="num mono">{formatVnd(ch.expected_vnd, locale)}</td>
                        <td
                          className="num mono"
                          style={{
                            fontWeight: ch.leakage_vnd > 0 ? 600 : 400,
                            color: ch.leakage_vnd > 0 ? "var(--prio-p1-fg)" : "var(--fg-muted)",
                          }}
                        >
                          {formatVnd(ch.leakage_vnd, locale)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div
              className="table-scroll"
              role="region"
              aria-label="Gợi ý giải pháp VPBank Fit"
              tabIndex={0}
            >
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Giải pháp đề xuất</th>
                    <th scope="col">Ưu tiên</th>
                    <th scope="col">Trọng tâm tối ưu</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vpbank_fit.map((rec) => (
                    <tr key={rec.product}>
                      <td style={{ fontWeight: 600, color: "var(--brand-primary)" }}>
                        {rec.product}
                      </td>
                      <td>
                        <span className="meta-tag">{rec.priority}</span>
                      </td>
                      <td style={{ color: "var(--fg-secondary)" }}>{rec.vpbank_closest_vi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <InvestigationDrawer
        merchantId={session.merchantId}
        orderId={activeOrderId}
        onClose={() => setActiveOrderId(null)}
      />
        </>
      )}
    </>
  );
}

"use strict";

const SAMPLE_UPLOAD_CSV = [
  "ma_don,kenh,nha_cung_cap,ngay_don,so_tien,phi_ship",
  "ORD-UPLOAD-001,vietqr,VPBank-QR,2026-12-01 09:30:00,450000,0",
  "ORD-UPLOAD-002,cod,GHN-Mock,2026-12-01 14:15:00,1250000,30000",
  "ORD-UPLOAD-003,card,CardGate-Legacy,2026-12-01 18:45:00,890000,0",
].join("\n");

const I18N = {
  vi: {
    searchPlaceholder: "Tìm merchant...",
    navBankRm: "Bank RM",
    navConsentAudit: "Consent & Audit",
    navUploadCsv: "Upload CSV",
    navCommandCenter: "Command Center",
    btnRefresh: "Làm mới",
    themeDark: "Tối",
    themeLight: "Sáng",
    rmTitle: "Tháng 12, 2026",
    labelMerchant: "Merchant",
    btnManageConsent: "Quản lý Consent",
    kpiGmvLabel: "Doanh thu quan sát (40 merchant)",
    kpiUnlockedSub: "đã mở khóa SME Lending",
    kpiExposureLabel: "Open Exposure toàn danh mục",
    kpiTrackedSub: "merchant đang theo dõi",
    statusLocked: "Đã khóa",
    statusUnlocked: "Đã mở khóa",
    statusNotFound: "Không tìm thấy",
    loadingConsent: "Đang tải trạng thái Consent",
    chartTitle: "Doanh thu và rủi ro rò rỉ theo 6 kênh",
    portfolioTitle: "Portfolio 40 Merchant & VPBank Fit",
    feeScheduleLabel: "Biểu phí",
    searchMerchant: "Tìm merchant",
    filterAll: "Tất cả Consent",
    filterUnlocked: "Đã mở khóa Lending",
    filterLocked: "Đang khóa Lending",
    colType: "Loại hình",
    colFit: "Gợi ý VPBank Fit",
    colAction: "Thao tác",
    loadingPortfolio: "Đang tải danh sách 40 merchant",
    noMatchingMerchant: "Không có merchant phù hợp bộ lọc",
    btnOpen: "Mở",
    btnGrantAccess: "Cấp quyền",
    consentNotGranted: "Chưa bật Consent",
    verifiedRevenueLabel: "Doanh thu xác thực",
    labelActor: "Người thao tác",
    consentScopesTitle: "Phạm vi Consent của Merchant",
    auditLogTitle: "Nhật ký Kiểm toán (Append-only)",
    filterOrder: "Lọc mã đơn",
    filterActor: "Lọc người duyệt",
    btnFilter: "Lọc",
    labelExportOrder: "Mã đơn xuất Evidence Pack",
    colTime: "Thời gian",
    colAuditAction: "Hành động",
    colActor: "Người thực hiện",
    colDetails: "Chi tiết",
    auditEmptyInit: "Chọn merchant để xem nhật ký kiểm toán",
    auditEmptyFilter: "Chưa có bản ghi audit phù hợp",
    consentEnabled: "Đang bật",
    consentDisabled: "Đang tắt",
    btnEnableConsent: "Bật Consent",
    btnDisableConsent: "Tắt Consent",
    updatedBy: "Người cập nhật",
    labelTargetMerchant: "Merchant đích",
    uploadCardTitle: "Nạp tệp đơn hàng (.csv / .xlsx)",
    uploadHint: "Chọn file .csv hoặc .xlsx để nạp đơn hàng.",
    btnUpload: "Tải lên hệ thống",
    btnUploadSample: "Nạp file mẫu (sample_upload.csv)",
    btnDownloadSample: "Tải sample_upload.csv",
    btnCheckDashboard: "Kiểm tra Dashboard API",
    cmdPreviewHint: "Chọn merchant rồi nhấn <strong>Kiểm tra Dashboard API</strong>.",
    apiConnecting: "Đang kết nối...",
    apiOffline: "Mất kết nối API",
    selectPlaceholder: "Chọn...",
    chCod: "COD",
    chMarketplace: "Sàn TMĐT",
    chCard: "Thẻ",
    chVietqr: "VietQR",
    chEwallet: "Ví điện tử",
    chCash: "Tiền mặt",
    descReconciliation: "Đối soát giao dịch & sao kê",
    descVpbankFit: "Gợi ý sản phẩm VPBank theo kênh",
    descSmeLending: "Mở khóa doanh thu xác thực SME Lending",
    toastConsentOn: "Đã bật",
    toastConsentOff: "Đã tắt",
    toastFor: "cho",
    toastConsentErr: "Lỗi cập nhật Consent",
    toastOrderRequired: "Vui lòng nhập mã đơn để xuất Evidence Pack",
    toastExportOk: "Đã xuất Evidence Pack cho",
    toastExportErr: "Không thể xuất Evidence Pack",
    uploadLoading: "Đang tải lên và nạp dữ liệu...",
    uploadSuccess: "Đã nạp",
    uploadOrdersFor: "đơn cho",
    toastUploadOk: "đơn vào",
    uploadErr: "Lỗi upload",
    dashboardLoading: "Đang tải dashboard cho",
    dashboardErr: "Lỗi tải dashboard",
    toastSelectFile: "Vui lòng chọn file .csv hoặc .xlsx trước",
    toastApiErr: "Không thể kết nối API",
    chartAria: "Biểu đồ GMV và phân bổ rủi ro theo 6 kênh thanh toán",
  },
  en: {
    searchPlaceholder: "Search merchant...",
    navBankRm: "Bank RM",
    navConsentAudit: "Consent & Audit",
    navUploadCsv: "Upload CSV",
    navCommandCenter: "Command Center",
    btnRefresh: "Refresh",
    themeDark: "Dark",
    themeLight: "Light",
    rmTitle: "December 2026",
    labelMerchant: "Merchant",
    btnManageConsent: "Manage Consent",
    kpiGmvLabel: "Observed GMV (40 merchants)",
    kpiUnlockedSub: "SME Lending unlocked",
    kpiExposureLabel: "Total Open Exposure",
    kpiTrackedSub: "merchants tracked",
    statusLocked: "Locked",
    statusUnlocked: "Unlocked",
    statusNotFound: "Not found",
    loadingConsent: "Loading consent status",
    chartTitle: "Revenue & Leakage Risk by 6 Channels",
    portfolioTitle: "40-Merchant Portfolio & VPBank Fit",
    feeScheduleLabel: "Fee schedule",
    searchMerchant: "Search merchant",
    filterAll: "All Consent",
    filterUnlocked: "Lending Unlocked",
    filterLocked: "Lending Locked",
    colType: "Business Type",
    colFit: "VPBank Fit",
    colAction: "Action",
    loadingPortfolio: "Loading 40 merchants",
    noMatchingMerchant: "No merchants match filter",
    btnOpen: "Open",
    btnGrantAccess: "Grant",
    consentNotGranted: "Consent not granted",
    verifiedRevenueLabel: "Verified Revenue",
    labelActor: "Actor",
    consentScopesTitle: "Merchant Consent Scopes",
    auditLogTitle: "Audit Log (Append-only)",
    filterOrder: "Filter order ID",
    filterActor: "Filter actor",
    btnFilter: "Filter",
    labelExportOrder: "Order ID for Evidence Pack",
    colTime: "Timestamp",
    colAuditAction: "Action",
    colActor: "Actor",
    colDetails: "Details",
    auditEmptyInit: "Select a merchant to view audit log",
    auditEmptyFilter: "No matching audit events",
    consentEnabled: "Enabled",
    consentDisabled: "Disabled",
    btnEnableConsent: "Enable",
    btnDisableConsent: "Disable",
    updatedBy: "Updated by",
    labelTargetMerchant: "Target Merchant",
    uploadCardTitle: "Ingest Order File (.csv / .xlsx)",
    uploadHint: "Select a .csv or .xlsx file to ingest orders.",
    btnUpload: "Upload",
    btnUploadSample: "Upload Sample (sample_upload.csv)",
    btnDownloadSample: "Download sample_upload.csv",
    btnCheckDashboard: "Check Dashboard API",
    cmdPreviewHint: "Select a merchant and click <strong>Check Dashboard API</strong>.",
    apiConnecting: "Connecting...",
    apiOffline: "API offline",
    selectPlaceholder: "Select...",
    chCod: "COD",
    chMarketplace: "Marketplace",
    chCard: "Card",
    chVietqr: "VietQR",
    chEwallet: "E-Wallet",
    chCash: "Cash",
    descReconciliation: "Auto-reconcile orders & statements",
    descVpbankFit: "VPBank product fit by channel mix",
    descSmeLending: "Unlock verified revenue for SME Lending",
    toastConsentOn: "Enabled",
    toastConsentOff: "Disabled",
    toastFor: "for",
    toastConsentErr: "Failed to update consent",
    toastOrderRequired: "Enter an order ID to export Evidence Pack",
    toastExportOk: "Exported Evidence Pack for",
    toastExportErr: "Failed to export Evidence Pack",
    uploadLoading: "Uploading and ingesting data...",
    uploadSuccess: "Ingested",
    uploadOrdersFor: "orders for",
    toastUploadOk: "orders into",
    uploadErr: "Upload error",
    dashboardLoading: "Loading dashboard for",
    dashboardErr: "Failed to load dashboard",
    toastSelectFile: "Please select a .csv or .xlsx file first",
    toastApiErr: "Cannot connect to API",
    chartAria: "GMV and leakage risk chart across 6 payment channels",
  },
};

const CHANNEL_SERIES = [
  { key: "cod", i18nKey: "chCod", color: "#f5a623" },
  { key: "marketplace", i18nKey: "chMarketplace", color: "#52a9ff" },
  { key: "card", i18nKey: "chCard", color: "#3ec9b6" },
  { key: "vietqr", i18nKey: "chVietqr", color: "#4cc38a" },
  { key: "ewallet", i18nKey: "chEwallet", color: "#a1a1a6" },
  { key: "cash", i18nKey: "chCash", color: "#737373" },
];

const VALID_TABS = new Set(["rm-cockpit", "consent-audit", "upload-csv", "command-slot"]);

const ICONS = {
  lock: `<svg class="icon-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  check: `<svg class="icon-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>`,
  alert: `<svg class="icon-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`,
};

const state = {
  portfolio: [],
  consents: [],
  feeScheduleDate: "2026-08-01",
  selectedMerchantId: "MCH-018",
  auditEvents: [],
  auditLoaded: false,
  theme: document.documentElement.getAttribute("data-theme") || "dark",
  lang: localStorage.getItem("revguard-lang") === "en" ? "en" : "vi",
  activeTab: "rm-cockpit",
  apiToolsCount: null,
};

function t(key) {
  return (I18N[state.lang] && I18N[state.lang][key]) || I18N.vi[key] || key;
}

function getConsentDesc(scope) {
  if (scope === "RECONCILIATION") return t("descReconciliation");
  if (scope === "VPBANK_PRODUCT_FIT") return t("descVpbankFit");
  if (scope === "SME_LENDING_VERIFIED_REVENUE") return t("descSmeLending");
  return "";
}

function applyLang(lang) {
  const next = lang === "en" ? "en" : "vi";
  state.lang = next;
  localStorage.setItem("revguard-lang", next);
  document.documentElement.lang = next;

  const btnVi = document.getElementById("btnLangVi");
  const btnEn = document.getElementById("btnLangEn");
  if (btnVi && btnEn) {
    btnVi.classList.toggle("active", next === "vi");
    btnVi.setAttribute("aria-pressed", String(next === "vi"));
    btnEn.classList.toggle("active", next === "en");
    btnEn.setAttribute("aria-pressed", String(next === "en"));
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
  });

  const healthTxt = document.getElementById("healthText");
  if (healthTxt) {
    if (state.apiToolsCount !== null) {
      healthTxt.textContent = `API OK · ${state.apiToolsCount} tools`;
    } else {
      healthTxt.textContent = t("apiConnecting");
    }
  }

  document.querySelectorAll("select").forEach((sel) => syncCustomSelect(sel));
  if (state.portfolio.length) {
    renderSmeLendingPanel();
    renderChannelChart();
    renderPortfolioTable();
  }
  if (state.consents.length) renderConsents();
  if (state.auditLoaded) renderAuditTable();
}

function getApiBase() {
  return document.getElementById("apiBaseInput").value.trim().replace(/\/+$/, "");
}

function fmtVnd(value) {
  if (value === null || value === undefined) return "—";
  return `${Math.round(Number(value)).toLocaleString("vi-VN")} ₫`;
}

function escapeHtml(raw) {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  state.theme = next;
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("revguard-theme", next);

  const btnDark = document.getElementById("btnThemeDark");
  const btnLight = document.getElementById("btnThemeLight");
  if (btnDark && btnLight) {
    btnDark.classList.toggle("active", next === "dark");
    btnDark.setAttribute("aria-pressed", String(next === "dark"));
    btnLight.classList.toggle("active", next === "light");
    btnLight.setAttribute("aria-pressed", String(next === "light"));
  }
  renderChannelChart();
}

async function apiJson(path, options = {}) {
  const res = await fetch(`${getApiBase()}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `HTTP ${res.status}`);
  }
  return data;
}

function switchTab(tabId, pushHash = true) {
  const validTab = VALID_TABS.has(tabId) ? tabId : "rm-cockpit";
  state.activeTab = validTab;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === validTab);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${validTab}`);
  });
  if (pushHash && window.location.hash !== `#${validTab}`) {
    history.replaceState(null, "", `#${validTab}`);
  }
}

function syncMerchantSelectors(merchants) {
  const selectors = [
    "smeMerchantSelect",
    "consentMerchantSelect",
    "uploadMerchantSelect",
    "cmdMerchantSelect",
  ];
  selectors.forEach((id) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = merchants
      .map((m) => `<option value="${escapeHtml(m.merchant_id)}">${escapeHtml(m.merchant_id)} — ${escapeHtml(m.merchant_name)}</option>`)
      .join("");
    sel.value = state.selectedMerchantId;
    syncCustomSelect(sel);
  });
}

function closeAllCustomSelects(exceptWrap = null) {
  document.querySelectorAll(".custom-select.is-open").forEach((wrap) => {
    if (wrap === exceptWrap) return;
    wrap.classList.remove("is-open");
    wrap.querySelector(".custom-select-menu")?.classList.add("hidden");
    wrap.querySelector(".custom-select-trigger")?.setAttribute("aria-expanded", "false");
  });
}

function syncCustomSelect(sel) {
  if (!sel) return;
  let wrap = sel.closest(".custom-select");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "custom-select";
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add("native-select-hidden");
    sel.tabIndex = -1;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "custom-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `<span class="custom-select-label"></span><svg class="custom-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

    const menu = document.createElement("div");
    menu.className = "custom-select-menu hidden";
    menu.setAttribute("role", "listbox");

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains("is-open");
      closeAllCustomSelects(wrap);
      wrap.classList.toggle("is-open", willOpen);
      menu.classList.toggle("hidden", !willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) {
        menu.querySelector(".custom-select-option.is-selected")?.scrollIntoView({ block: "nearest" });
      }
    });

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
  }

  const labelEl = wrap.querySelector(".custom-select-label");
  const menu = wrap.querySelector(".custom-select-menu");
  const selectedOpt = sel.options[sel.selectedIndex] || sel.options[0];
  labelEl.textContent = selectedOpt ? selectedOpt.textContent : t("selectPlaceholder");

  menu.innerHTML = Array.from(sel.options)
    .map((opt) => {
      const isSel = opt.value === sel.value;
      const checkSvg = isSel
        ? `<svg class="custom-select-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>`
        : "";
      return `<button type="button" role="option" aria-selected="${isSel}" class="custom-select-option${isSel ? " is-selected" : ""}" data-value="${escapeHtml(opt.value)}"><span>${escapeHtml(opt.textContent)}</span>${checkSvg}</button>`;
    })
    .join("");

  menu.querySelectorAll(".custom-select-option").forEach((optBtn) => {
    optBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextVal = optBtn.dataset.value;
      if (sel.value !== nextVal) {
        sel.value = nextVal;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      syncCustomSelect(sel);
      closeAllCustomSelects();
    });
  });
}

function initAllCustomSelects() {
  document.querySelectorAll("select").forEach((sel) => syncCustomSelect(sel));
  if (!initAllCustomSelects._bound) {
    document.addEventListener("click", () => closeAllCustomSelects());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllCustomSelects();
    });
    initAllCustomSelects._bound = true;
  }
}

async function checkHealth() {
  const pill = document.getElementById("healthPill");
  const txt = document.getElementById("healthText");
  try {
    const h = await apiJson("/health");
    state.apiToolsCount = h.readonly_tools_count;
    txt.textContent = `API OK · ${h.readonly_tools_count} tools`;
    pill.className = "status-indicator is-ok";
  } catch (err) {
    state.apiToolsCount = null;
    txt.textContent = t("apiOffline");
    pill.className = "status-indicator is-err";
  }
}

let portfolioInFlight = null;

async function loadPortfolio() {
  if (portfolioInFlight) return portfolioInFlight;
  portfolioInFlight = (async () => {
    const data = await apiJson("/rm/portfolio");
    state.portfolio = data.merchants || [];
    state.feeScheduleDate = data.fee_schedule_effective_from || "2026-08-01";
    const displayFeeDate = state.feeScheduleDate === "2026-08-01" ? "01/08/2026" : state.feeScheduleDate;
    const feeDateEl = document.getElementById("feeScheduleDate");
    if (feeDateEl) feeDateEl.textContent = displayFeeDate;
    const sideFeeEl = document.getElementById("sidebarFeeDate");
    if (sideFeeEl) sideFeeEl.textContent = displayFeeDate;
    document.getElementById("navPortfolioCount").textContent = `${state.portfolio.length}`;

    if (!document.getElementById("smeMerchantSelect").options.length) {
      syncMerchantSelectors(state.portfolio);
    }
    renderPortfolioSummary();
    renderSmeLendingPanel();
    renderChannelChart();
    renderPortfolioTable();
  })();
  try {
    await portfolioInFlight;
  } finally {
    portfolioInFlight = null;
  }
}

function renderPortfolioSummary() {
  const totalMerchants = state.portfolio.length;
  let totalGmv = 0;
  let totalExposure = 0;
  let unlocked = 0;

  state.portfolio.forEach((m) => {
    const summary = m.vpbank_fit?.leakage_summary || {};
    totalGmv += Number(summary.total_gmv_vnd || 0);
    totalExposure += Number(summary.leakage_vnd || 0);
    if (!m.locked) unlocked += 1;
  });

  document.getElementById("kpiMerchants").textContent = `${totalMerchants}`;
  document.getElementById("kpiTotalGmv").textContent = fmtVnd(totalGmv);
  document.getElementById("kpiTotalExposure").textContent = fmtVnd(totalExposure);
  document.getElementById("kpiUnlockedCount").textContent = `${unlocked} / ${totalMerchants}`;
}

function renderSmeLendingPanel() {
  const mid = document.getElementById("smeMerchantSelect").value || state.selectedMerchantId;
  const body = document.getElementById("smeLendingBody");
  const badge = document.getElementById("smeGateBadge");
  const item = state.portfolio.find((m) => m.merchant_id === mid);
  if (!item) {
    badge.textContent = t("statusNotFound");
    badge.className = "status-tag status-locked";
    body.innerHTML = `<p class="muted">${escapeHtml(mid)}</p>`;
    return;
  }

  if (item.locked) {
    badge.textContent = t("statusLocked");
    badge.className = "status-tag status-locked";
    body.innerHTML = `
      <div class="vault-locked">
        <div class="vault-left">
          <div class="vault-icon-box">${ICONS.lock}</div>
          <div class="vault-copy">
            <strong>${escapeHtml(item.merchant_id)} — ${escapeHtml(item.merchant_name)}</strong>
            <p>${escapeHtml(t("consentNotGranted"))} <span class="mono">SME_LENDING_VERIFIED_REVENUE</span></p>
          </div>
        </div>
        <button class="btn btn-primary btn-sm" type="button" onclick="openConsentFor('${escapeHtml(item.merchant_id)}')">${escapeHtml(t("btnGrantAccess"))}</button>
      </div>`;
    return;
  }

  badge.textContent = t("statusUnlocked");
  badge.className = "status-tag status-open";
  const summary = item.vpbank_fit?.leakage_summary || {};
  const products = (item.vpbank_fit?.recommended_products || [])
    .map((p) => `<span class="fit-chip"><strong>${escapeHtml(p.product_code)}</strong> ${escapeHtml(p.fee_display)}</span>`)
    .join("");

  body.innerHTML = `
    <div class="lending-unlocked">
      <div class="vpbank-card-object">
        <div>
          <p class="card-rev-label">${escapeHtml(t("verifiedRevenueLabel"))} (${escapeHtml(item.merchant_id)})</p>
          <strong class="card-rev-value tabular">${fmtVnd(item.verified_revenue_for_lending)}</strong>
        </div>
        <div class="card-meta-right">
          <span class="mono">${escapeHtml(item.vpbank_account_masked)}</span>
          <span>Exposure: ${fmtVnd(summary.leakage_vnd || 0)}</span>
        </div>
      </div>
      <div>${products}</div>
    </div>`;
}

function renderChannelChart() {
  const wrap = document.getElementById("channelChartWrap");
  const legend = document.getElementById("channelChartLegend");
  if (!state.portfolio.length) return;

  const isLight = state.theme === "light";
  const gridStroke = isLight ? "rgba(23,23,23,0.08)" : "rgba(237,237,237,0.08)";
  const zeroStroke = isLight ? "rgba(23,23,23,0.22)" : "rgba(237,237,237,0.2)";
  const tickFill = isLight ? "#737373" : "#85858b";
  const labelFill = isLight ? "#171717" : "#ededed";
  const subFill = isLight ? "#525252" : "#a1a1a6";

  const totals = {};
  CHANNEL_SERIES.forEach((s) => {
    totals[s.key] = { gmv: 0, orders: 0, riskWeight: 0 };
  });

  state.portfolio.forEach((m) => {
    const mix = m.vpbank_fit?.channel_mix || {};
    const anomalyOrders = Number(m.vpbank_fit?.leakage_summary?.anomaly_orders || 0);
    const totalOrders = Math.max(1, Number(m.vpbank_fit?.leakage_summary?.total_orders || 1));
    const merchantAnomalyShare = anomalyOrders / totalOrders;

    CHANNEL_SERIES.forEach((s) => {
      const ch = mix[s.key];
      if (ch) {
        const gmv = Number(ch.gmv_vnd || 0);
        totals[s.key].gmv += gmv;
        totals[s.key].orders += Number(ch.order_count || 0);
        totals[s.key].riskWeight += gmv * merchantAnomalyShare;
      }
    });
  });

  const rawMax = Math.max(1, ...CHANNEL_SERIES.map((s) => totals[s.key].gmv));
  const maxGmv = Math.ceil(rawMax * 1.18);

  legend.innerHTML = CHANNEL_SERIES.map(
    (s) => `<span class="legend-item"><span class="legend-swatch" style="background:${s.color}"></span>${escapeHtml(t(s.i18nKey))}</span>`
  ).join("");

  const width = 960;
  const height = 280;
  const padL = 70;
  const padR = 36;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const zeroY = 190;
  const topSpan = zeroY - padT;
  const mirrorSpan = height - padB - zeroY;

  const gridLines = [0.25, 0.5, 0.75, 1].map((t) => {
    const y = zeroY - topSpan * t;
    const valM = Math.round((maxGmv * t) / 1_000_000);
    return `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="${gridStroke}" stroke-width="1" />
      <text x="${padL - 10}" y="${y + 4}" text-anchor="end" fill="${tickFill}" font-family="JetBrains Mono, monospace" font-size="11">${valM}M</text>`;
  }).join("");

  const mirrorGrid = `
    <line x1="${padL}" y1="${zeroY}" x2="${width - padR}" y2="${zeroY}" stroke="${zeroStroke}" stroke-width="1" />
    <text x="${padL - 10}" y="${zeroY + 4}" text-anchor="end" fill="${tickFill}" font-family="JetBrains Mono, monospace" font-size="11">0</text>
    <line x1="${padL}" y1="${zeroY + mirrorSpan * 0.65}" x2="${width - padR}" y2="${zeroY + mirrorSpan * 0.65}" stroke="${gridStroke}" stroke-width="1" stroke-dasharray="3 3" />`;

  // Overlapping Ember-style layered curves (shifted cluster centered across channels)
  const innerPad = 60;
  const stepX = (plotW - innerPad * 2) / (CHANNEL_SERIES.length - 1);
  const maxRisk = Math.max(1, ...CHANNEL_SERIES.map((s) => totals[s.key].riskWeight));

  const curves = CHANNEL_SERIES.map((s, idx) => {
    const gmv = totals[s.key].gmv;
    const risk = totals[s.key].riskWeight;
    const cx = padL + innerPad + idx * stepX;
    const peakY = zeroY - topSpan * (gmv / maxGmv);
    const mirrorY = zeroY + mirrorSpan * 0.82 * (risk / maxRisk);

    const span = 165;
    const lx = Math.max(padL, cx - span);
    const rx = Math.min(width - padR, cx + span);
    const topD = `M ${lx} ${zeroY} C ${cx - span * 0.45} ${zeroY}, ${cx - span * 0.28} ${peakY}, ${cx} ${peakY} C ${cx + span * 0.28} ${peakY}, ${cx + span * 0.45} ${zeroY}, ${rx} ${zeroY}`;
    const mirrorD = `M ${lx} ${zeroY} C ${cx - span * 0.45} ${zeroY}, ${cx - span * 0.28} ${mirrorY}, ${cx} ${mirrorY} C ${cx + span * 0.28} ${mirrorY}, ${cx + span * 0.45} ${zeroY}, ${rx} ${zeroY}`;
    const gmvM = Math.round(gmv / 1_000_000);

    return `
      <path d="${topD} Z" fill="${s.color}" fill-opacity="${idx < 2 ? 0.08 : 0.04}" />
      <path d="${topD}" fill="none" stroke="${s.color}" stroke-width="${idx < 2 ? 2 : 1.5}" stroke-opacity="${idx < 3 ? 0.95 : 0.65}" />
      <path d="${mirrorD}" fill="none" stroke="${s.color}" stroke-width="1.2" stroke-opacity="0.38" stroke-dasharray="3 3" />
      <circle cx="${cx}" cy="${peakY}" r="3.5" fill="${s.color}" />
      <text x="${cx}" y="${Math.max(padT + 8, peakY - 8)}" text-anchor="middle" fill="${labelFill}" font-family="JetBrains Mono, monospace" font-size="11">${gmvM}M</text>
      <text x="${cx}" y="${height - 8}" text-anchor="middle" fill="${subFill}" font-family="Be Vietnam Pro, sans-serif" font-size="11">${escapeHtml(t(s.i18nKey))}</text>`;
  }).join("");

  wrap.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(t("chartAria"))}">
      ${gridLines}
      ${mirrorGrid}
      ${curves}
    </svg>`;
}

function renderPortfolioTable() {
  const topSearch = document.getElementById("rmSearchInput").value.trim().toLowerCase();
  const sideSearch = document.getElementById("sidebarSearchInput").value.trim().toLowerCase();
  const q = topSearch || sideSearch;
  const lockFilter = document.getElementById("rmFilterConsent").value;
  const tbody = document.getElementById("rmPortfolioBody");

  const filtered = state.portfolio.filter((m) => {
    const hitQuery =
      !q ||
      m.merchant_id.toLowerCase().includes(q) ||
      m.merchant_name.toLowerCase().includes(q) ||
      m.archetype.toLowerCase().includes(q);
    const hitLock =
      lockFilter === "all" ||
      (lockFilter === "locked" && m.locked) ||
      (lockFilter === "unlocked" && !m.locked);
    return hitQuery && hitLock;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted center">${escapeHtml(t("noMatchingMerchant"))}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((m) => {
      const summary = m.vpbank_fit?.leakage_summary || {};
      const totalOrders = Number(summary.total_orders || 0);
      const anomalyOrders = Number(summary.anomaly_orders || 0);
      const matchRate = totalOrders > 0 ? (((totalOrders - anomalyOrders) * 100) / totalOrders).toFixed(1) : "—";
      const products = (m.vpbank_fit?.recommended_products || [])
        .map((p) => `<span class="fit-chip" title="${escapeHtml(p.fit_reason || "")}"><strong>${escapeHtml(p.product_code)}</strong> ${escapeHtml(p.fee_display)}</span>`)
        .join("");

      const consentBadge = m.locked
        ? `<span class="status-tag status-locked">${escapeHtml(t("statusLocked"))}</span>`
        : `<span class="status-tag status-open">${fmtVnd(m.verified_revenue_for_lending)}</span>`;

      return `
        <tr>
          <td>
            <strong class="mono">${escapeHtml(m.merchant_id)}</strong>
            <span class="merchant-name">${escapeHtml(m.merchant_name)}</span>
          </td>
          <td class="muted">${escapeHtml(m.archetype)}</td>
          <td class="num">${fmtVnd(summary.total_gmv_vnd || 0)}</td>
          <td class="num">${matchRate}%</td>
          <td class="num text-negative">${fmtVnd(summary.leakage_vnd || 0)}</td>
          <td>${products || `<span class="muted">${escapeHtml(m.vpbank_fit?.status || "—")}</span>`}</td>
          <td>${consentBadge}</td>
          <td class="num">
            <button class="btn btn-secondary btn-sm" type="button" onclick="openConsentFor('${escapeHtml(m.merchant_id)}')">${escapeHtml(t("btnOpen"))}</button>
          </td>
        </tr>`;
    })
    .join("");
}

async function syncDefaultOrderForMerchant(merchantId) {
  const input = document.getElementById("exportOrderIdInput");
  if (!input) return;
  try {
    const dash = await apiJson(`/merchants/${encodeURIComponent(merchantId)}/dashboard`);
    const queue = dash.action_queue || [];
    const preferred = queue.find((item) => item.order_id === "ORD-00047")?.order_id || queue[0]?.order_id;
    const auditOrder = (state.auditEvents || []).find((e) => e.order_id)?.order_id;
    input.value = preferred || auditOrder || "";
  } catch {
    const auditOrder = (state.auditEvents || []).find((e) => e.order_id)?.order_id;
    input.value = auditOrder || "";
  }
}

async function loadMerchantGovernance(merchantId) {
  await Promise.all([loadConsents(merchantId), loadAudit(merchantId)]);
  await syncDefaultOrderForMerchant(merchantId);
}

window.openConsentFor = async function (merchantId) {
  state.selectedMerchantId = merchantId;
  syncMerchantSelectors(state.portfolio);
  switchTab("consent-audit");
  await loadMerchantGovernance(merchantId);
};

async function loadConsents(merchantId) {
  const data = await apiJson(`/merchants/${encodeURIComponent(merchantId)}/consent`);
  state.consents = data.consents || [];
  renderConsents(merchantId);
}

function renderConsents(merchantId = state.selectedMerchantId) {
  const grid = document.getElementById("consentGrid");
  grid.innerHTML = state.consents
    .map((c) => {
      const statusBadge = c.granted
        ? `<span class="status-tag status-open">${escapeHtml(t("consentEnabled"))}</span>`
        : `<span class="status-tag status-locked">${escapeHtml(t("consentDisabled"))}</span>`;
      const btnLabel = c.granted ? t("btnDisableConsent") : t("btnEnableConsent");
      const nextVal = !c.granted;
      return `
        <div class="consent-item">
          <div>
            <div class="consent-head">
              <span class="consent-scope">${escapeHtml(c.scope)}</span>
              ${statusBadge}
            </div>
            <p class="consent-desc">${escapeHtml(getConsentDesc(c.scope))}</p>
          </div>
          <div class="consent-foot">
            <p class="consent-actor">${escapeHtml(t("updatedBy"))}: ${escapeHtml(c.granted_by || "—")}</p>
            <button
              class="btn ${c.granted ? "btn-secondary" : "btn-primary"} btn-sm"
              type="button"
              onclick="toggleConsent('${escapeHtml(merchantId)}', '${escapeHtml(c.scope)}', ${nextVal})"
            >${escapeHtml(btnLabel)}</button>
          </div>
        </div>`;
    })
    .join("");
}

window.toggleConsent = async function (merchantId, scope, granted) {
  const actor = document.getElementById("consentActorInput").value.trim() || "Trần Minh Anh";
  try {
    await apiJson(`/merchants/${encodeURIComponent(merchantId)}/consent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, granted, actor }),
    });
    showToast(`${granted ? t("toastConsentOn") : t("toastConsentOff")} ${scope} ${t("toastFor")} ${merchantId}`);
    await Promise.all([loadConsents(merchantId), loadAudit(merchantId), loadPortfolio()]);
  } catch (err) {
    showToast(`${t("toastConsentErr")}: ${err.message}`);
  }
};

async function loadAudit(merchantId) {
  const orderFilter = document.getElementById("auditOrderFilter").value.trim();
  const qs = orderFilter ? `?order_id=${encodeURIComponent(orderFilter)}&limit=200` : "?limit=200";
  const data = await apiJson(`/merchants/${encodeURIComponent(merchantId)}/audit${qs}`);
  state.auditEvents = data.events || [];
  state.auditLoaded = true;
  document.getElementById("navAuditCount").textContent = `${state.auditEvents.length}`;
  renderAuditTable();
}

function renderAuditTable() {
  const actorFilter = document.getElementById("auditActorFilter").value.trim().toLowerCase();
  const tbody = document.getElementById("auditTableBody");
  const rows = state.auditEvents.filter(
    (e) => !actorFilter || (e.actor || "").toLowerCase().includes(actorFilter)
  );

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted center">${escapeHtml(t("auditEmptyFilter"))}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map(
      (e) => `
      <tr>
        <td class="mono">${escapeHtml(e.created_at || "—")}</td>
        <td class="mono">${escapeHtml(e.event_id)}</td>
        <td class="mono">${escapeHtml(e.order_id || "—")}</td>
        <td><strong>${escapeHtml(e.action)}</strong></td>
        <td>${escapeHtml(e.actor)}</td>
        <td class="mono">${escapeHtml(e.rule_version || "—")}</td>
        <td class="mono muted audit-payload">${escapeHtml(JSON.stringify(e.payload || {}))}</td>
      </tr>`
    )
    .join("");
}

async function exportEvidencePack() {
  const mid = document.getElementById("consentMerchantSelect").value || state.selectedMerchantId;
  const oid = document.getElementById("exportOrderIdInput").value.trim();
  if (!oid) {
    showToast(t("toastOrderRequired"));
    return;
  }
  try {
    const data = await apiJson(`/merchants/${encodeURIComponent(mid)}/orders/${encodeURIComponent(oid)}`);
    const blob = new Blob([JSON.stringify(data.evidence_pack || data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `evidence_pack_${mid}_${oid}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${t("toastExportOk")} ${oid}`);
  } catch (err) {
    showToast(`${t("toastExportErr")}: ${err.message}`);
  }
}

async function uploadOrderFile(file, filename) {
  const mid = document.getElementById("uploadMerchantSelect").value || state.selectedMerchantId;
  const formData = new FormData();
  formData.append("file", file, filename);

  const box = document.getElementById("uploadResult");
  box.classList.remove("hidden");
  box.textContent = t("uploadLoading");

  try {
    const res = await apiJson(`/merchants/${encodeURIComponent(mid)}/ingest/upload`, {
      method: "POST",
      body: formData,
    });
    box.innerHTML = `
      <span class="status-tag status-open">${ICONS.check} ${escapeHtml(t("uploadSuccess"))} ${res.ingested_count} ${escapeHtml(t("uploadOrdersFor"))} ${escapeHtml(res.merchant_id)}</span>
      <pre>${escapeHtml(JSON.stringify(res, null, 2))}</pre>`;
    showToast(`${t("uploadSuccess")} ${res.ingested_count} ${t("toastUploadOk")} ${mid}`);
    await Promise.all([loadPortfolio(), loadAudit(mid)]);
  } catch (err) {
    box.innerHTML = `<span class="status-tag status-locked">${ICONS.alert} ${escapeHtml(t("uploadErr"))}: ${escapeHtml(err.message)}</span>`;
  }
}

async function loadDashboardPreview() {
  const mid = document.getElementById("cmdMerchantSelect").value || state.selectedMerchantId;
  const box = document.getElementById("cmdPreviewBody");
  box.textContent = `${t("dashboardLoading")} ${mid}`;
  try {
    const [data, advisory] = await Promise.all([
      apiJson(`/merchants/${encodeURIComponent(mid)}/dashboard`),
      apiJson(`/merchants/${encodeURIComponent(mid)}/advisory`),
    ]);
    const channels = (advisory.by_channel || []).map((c) => `${c.channel_code}: ${c.order_count} đơn`).join(" · ");
    const assumptionNote = (advisory.advisory && advisory.advisory.assumption_note) || "Biểu phí VPBank 01/08/2026; SLA/tiết kiệm là giả định minh họa.";
    box.innerHTML = `
      <strong>${escapeHtml(data.merchant_id)} — ${escapeHtml(data.merchant_name)}</strong>
      <span class="muted"> · Match rate ${data.kpis.match_rate_pct}% · Open exposure ${fmtVnd(data.kpis.open_exposure_vnd)}</span>
      <p class="muted">${escapeHtml(channels)} — ${escapeHtml(assumptionNote)}</p>
      <pre>${escapeHtml(JSON.stringify({ kpis: data.kpis, top_3_queue: (data.action_queue || []).slice(0, 3) }, null, 2))}</pre>`;
  } catch (err) {
    box.innerHTML = `<span class="status-tag status-locked">${ICONS.alert} ${escapeHtml(t("dashboardErr"))}: ${escapeHtml(err.message)}</span>`;
  }
}

async function fetchGovernanceSnapshot(merchantId) {
  const mid = encodeURIComponent(merchantId || state.selectedMerchantId);
  const [approvals, audit] = await Promise.all([
    apiJson(`/merchants/${mid}/approvals`),
    apiJson(`/merchants/${mid}/audit?limit=200`),
  ]);
  return {
    approvals: approvals.approvals || [],
    decisions: (audit.events || []).map((ev) => ({
      actor_id: ev.actor,
      decision: (ev.payload && ev.payload.decision) || ev.action,
      comment: (ev.payload && ev.payload.comment) || "",
      timestamp: ev.created_at,
    })),
  };
}

async function submitApprovalDecision(merchantId, approvalId, payload) {
  const mid = encodeURIComponent(merchantId);
  const aid = encodeURIComponent(approvalId);
  if (payload && payload.proof_ref) {
    return apiJson(`/merchants/${mid}/approvals/${aid}/close`, {
      method: "POST",
      body: JSON.stringify({ proof_ref: payload.proof_ref, actor: payload.actor_id || "ops:closer" }),
    });
  }
  return apiJson(`/merchants/${mid}/approvals/${aid}/approve`, {
    method: "POST",
    body: JSON.stringify({
      approver_name: payload.actor_id || "",
      decision: payload.decision || "approve",
      note: payload.comment || "",
    }),
  });
}

function syncEmbeddedViews(merchantId) {
  const healthFrame = document.getElementById("merchantHealthFrame");
  if (healthFrame) {
    const nextHealth = `./merchant_health.html?embed=1&merchant=${encodeURIComponent(merchantId)}`;
    if (!healthFrame.src.includes(`merchant=${encodeURIComponent(merchantId)}`)) {
      healthFrame.src = nextHealth;
    }
  }
  const apprFrame = document.getElementById("approvalsFrame");
  if (apprFrame) {
    const nextAppr = `./approvals.html?embed=1&merchant=${encodeURIComponent(merchantId)}`;
    if (!apprFrame.src.includes(`merchant=${encodeURIComponent(merchantId)}`)) {
      apprFrame.src = nextAppr;
    }
  }
}

function bindEvents() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  window.addEventListener("hashchange", () => {
    const tab = window.location.hash.replace(/^#/, "");
    if (tab) switchTab(tab, false);
  });

  document.getElementById("btnLangVi").addEventListener("click", () => applyLang("vi"));
  document.getElementById("btnLangEn").addEventListener("click", () => applyLang("en"));
  document.getElementById("btnThemeDark").addEventListener("click", () => applyTheme("dark"));
  document.getElementById("btnThemeLight").addEventListener("click", () => applyTheme("light"));

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      document.getElementById("sidebarSearchInput").focus();
    }
  });

  document.getElementById("sidebarSearchInput").addEventListener("input", (e) => {
    document.getElementById("rmSearchInput").value = e.target.value;
    switchTab("rm-cockpit");
    renderPortfolioTable();
  });

  document.getElementById("apiBaseInput").addEventListener("change", initApp);
  document.getElementById("btnRefreshAll").addEventListener("click", initApp);
  document.getElementById("rmSearchInput").addEventListener("input", (e) => {
    document.getElementById("sidebarSearchInput").value = e.target.value;
    renderPortfolioTable();
  });
  document.getElementById("rmFilterConsent").addEventListener("change", renderPortfolioTable);
  document.getElementById("smeMerchantSelect").addEventListener("change", (e) => {
    state.selectedMerchantId = e.target.value;
    syncMerchantSelectors(state.portfolio);
    renderSmeLendingPanel();
  });
  document.getElementById("btnGoConsent").addEventListener("click", () => {
    const mid = document.getElementById("smeMerchantSelect").value || state.selectedMerchantId;
    window.openConsentFor(mid);
  });

  document.getElementById("consentMerchantSelect").addEventListener("change", async (e) => {
    state.selectedMerchantId = e.target.value;
    syncMerchantSelectors(state.portfolio);
    await loadMerchantGovernance(state.selectedMerchantId);
  });
  document.getElementById("btnFilterAudit").addEventListener("click", () => {
    const mid = document.getElementById("consentMerchantSelect").value || state.selectedMerchantId;
    loadAudit(mid);
  });
  document.getElementById("auditOrderFilter").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const mid = document.getElementById("consentMerchantSelect").value || state.selectedMerchantId;
      loadAudit(mid);
    }
  });
  document.getElementById("auditActorFilter").addEventListener("input", renderAuditTable);
  document.getElementById("btnExportEvidence").addEventListener("click", exportEvidencePack);
  document.getElementById("exportOrderIdInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      exportEvidencePack();
    }
  });

  document.getElementById("uploadForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const fileInput = document.getElementById("uploadFileInput");
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      showToast(t("toastSelectFile"));
      return;
    }
    uploadOrderFile(file, file.name);
  });
  document.getElementById("btnUploadSample").addEventListener("click", () => {
    const sampleBlob = new Blob([SAMPLE_UPLOAD_CSV], { type: "text/csv" });
    uploadOrderFile(sampleBlob, "sample_upload.csv");
  });
  document.getElementById("btnLoadDashboardPreview").addEventListener("click", loadDashboardPreview);
  document.getElementById("cmdMerchantSelect").addEventListener("change", (e) => {
    state.selectedMerchantId = e.target.value;
    syncEmbeddedViews(state.selectedMerchantId);
  });
}

async function initApp() {
  applyTheme(state.theme);
  applyLang(state.lang);
  const initialHash = window.location.hash.replace(/^#/, "");
  if (initialHash) switchTab(initialHash, false);

  await checkHealth();
  try {
    await loadPortfolio();
    await loadMerchantGovernance(state.selectedMerchantId);
  } catch (err) {
    showToast(`${t("toastApiErr")} (${err.message})`);
  }
}

bindEvents();
initAllCustomSelects();
initApp();

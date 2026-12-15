(() => {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const API_BASE = String(params.get("api") || window.REVGUARD_API_BASE || "").replace(/\/+$/, "");
  const state = {
    merchants: [],
    merchantId: params.get("merchant") || "MCH-018",
    report: null,
    loading: false,
    toastTimer: null,
  };

  const BUSINESS_LABELS = {
    household: "Hộ kinh doanh",
    company: "Doanh nghiệp",
  };
  const ARCHETYPE_LABELS = {
    offline_retail_cod: "Bán lẻ offline / COD",
    online_ecommerce: "Thương mại điện tử online",
  };

  const byId = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function fmtVnd(value) {
    const n = Number(value || 0);
    return `${n.toLocaleString("vi-VN")} ₫`;
  }

  function fmtSignedVnd(value) {
    const n = Number(value || 0);
    if (n === 0) return "0 ₫";
    return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("vi-VN")} ₫`;
  }

  function fmtCompactVnd(value) {
    const n = Math.abs(Number(value || 0));
    if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(".", ",")} tỷ ₫`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(".", ",")} tr ₫`;
    if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString("vi-VN")} nghìn ₫`;
    return `${n.toLocaleString("vi-VN")} ₫`;
  }

  function fmtPct(value) {
    return `${Number(value || 0).toFixed(1).replace(".", ",")}%`;
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const parts = String(iso).slice(0, 10).split("-");
    if (parts.length !== 3) return String(iso);
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function exposureClass(value) {
    const n = Number(value || 0);
    if (n > 0) return "text-danger";
    if (n < 0) return "text-info";
    return "text-muted";
  }

  async function apiFetch(path, options = {}) {
    const { headers = {}, ...rest } = options;
    const response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: {
        Accept: "application/json",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      if (data && typeof data === "object" && data.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      } else if (typeof data === "string" && data.trim()) {
        detail = data.trim();
      }
      throw new Error(detail);
    }
    return data;
  }

  function showError(message) {
    const banner = byId("error-banner");
    banner.textContent = message;
    banner.classList.remove("hidden");
  }

  function clearError() {
    const banner = byId("error-banner");
    banner.textContent = "";
    banner.classList.add("hidden");
  }

  function showToast(message, kind = "info") {
    const toast = byId("toast");
    toast.textContent = message;
    toast.className = `toast toast-${kind}`;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      toast.className = "toast hidden";
    }, 4200);
  }

  function setBusy(isBusy) {
    state.loading = isBusy;
    const refreshBtn = byId("refresh-btn");
    refreshBtn.disabled = isBusy;
    refreshBtn.textContent = isBusy ? "Đang tải…" : "↻ Tải lại";
    if (!state.report) {
      byId("loading").classList.toggle("hidden", !isBusy);
      byId("report").classList.toggle("hidden", isBusy || !state.report);
    } else {
      byId("report").classList.toggle("is-loading", isBusy);
    }
  }

  async function loadMerchants() {
    try {
      const data = await apiFetch("/merchants");
      state.merchants = Array.isArray(data.merchants) ? data.merchants : [];
    } catch {
      state.merchants = [
        { merchant_id: "MCH-018", merchant_name: "MCH-018" },
        { merchant_id: "MCH-011", merchant_name: "MCH-011" },
      ];
    }
    const list = state.merchants.length
      ? state.merchants
      : [
          { merchant_id: "MCH-018", merchant_name: "MCH-018" },
          { merchant_id: "MCH-011", merchant_name: "MCH-011" },
        ];
    if (!list.some((item) => item.merchant_id === state.merchantId)) {
      state.merchantId = list[0].merchant_id;
    }
    const select = byId("merchant-select");
    select.innerHTML = list
      .map((item) => {
        const label = item.merchant_name && item.merchant_name !== item.merchant_id
          ? `${item.merchant_id} · ${item.merchant_name}`
          : item.merchant_id;
        return `<option value="${escapeHtml(item.merchant_id)}"${item.merchant_id === state.merchantId ? " selected" : ""}>${escapeHtml(label)}</option>`;
      })
      .join("");
    select.value = state.merchantId;
  }

  async function loadReport() {
    if (state.loading) return;
    clearError();
    setBusy(true);
    try {
      const report = await apiFetch(`/merchants/${encodeURIComponent(state.merchantId)}/advisory`);
      state.report = report;
      renderReport(report);
      const url = new URL(window.location.href);
      url.searchParams.set("merchant", state.merchantId);
      window.history.replaceState({}, "", url);
    } catch (error) {
      if (!state.report) {
        byId("report").classList.add("hidden");
      }
      showError(`Không tải được báo cáo cho ${state.merchantId}: ${error.message}`);
    } finally {
      state.loading = false;
      const refreshBtn = byId("refresh-btn");
      refreshBtn.disabled = false;
      refreshBtn.textContent = "↻ Tải lại";
      byId("loading").classList.add("hidden");
      if (state.report) {
        byId("report").classList.remove("hidden", "is-loading");
      }
    }
  }

  function renderReport(report) {
    const m = report.merchant;
    byId("page-lede").innerHTML =
      `Báo cáo sức khỏe của <strong>${escapeHtml(m.merchant_name)}</strong> (${escapeHtml(m.merchant_id)}) ` +
      `tại ngày chốt <strong>${escapeHtml(fmtDate(m.as_of_date))}</strong> — tổng hợp theo ` +
      `<code>channel_code</code> / <code>provider_code</code> và khuyến nghị VPBank kèm ghi chú giả định.`;
    renderConsentPills(report);
    renderMerchantCard(report);
    renderKpis(report);
    renderChannelChart(report);
    renderChannelTable(report);
    renderProviderTable(report);
    renderAdvisory(report);
    renderConsentDetail(report);
  }

  function renderConsentPills(report) {
    const advisory = report.advisory;
    const lending = report.lending_consent;
    const pills = [
      advisory.consent_granted
        ? { cls: "pill-ok", text: "VPBANK_PRODUCT_FIT: Đã bật" }
        : { cls: "pill-warn", text: "VPBANK_PRODUCT_FIT: Đang tắt" },
      lending.granted
        ? { cls: "pill-ok", text: "SME Lending: Đã opt-in" }
        : { cls: "pill-warn", text: "SME Lending: Đang khóa" },
    ];
    byId("consent-pills").innerHTML = pills
      .map((pill) => `<span class="pill ${pill.cls}">${escapeHtml(pill.text)}</span>`)
      .join("");
  }

  function renderMerchantCard(report) {
    const m = report.merchant;
    const advisory = report.advisory;
    const business = BUSINESS_LABELS[m.business_type] || m.business_type;
    const archetype = ARCHETYPE_LABELS[m.archetype] || m.archetype;
    const initial = (m.merchant_name || "M").trim().charAt(0).toUpperCase() || "M";
    byId("merchant-card").innerHTML = `
      <div class="merchant-identity">
        <div class="avatar" aria-hidden="true">${escapeHtml(initial)}</div>
        <div>
          <div class="merchant-code">
            ${escapeHtml(m.merchant_id)} · ${escapeHtml(business)} · ${escapeHtml(archetype)}
          </div>
          <h2>${escapeHtml(m.merchant_name)}</h2>
          <div class="merchant-meta">
            Tài khoản VPBank: <strong>${escapeHtml(m.vpbank_account_masked)}</strong>
            · ${escapeHtml(m.staff_count)} nhân sự
            · Ngày chốt số liệu: <strong>${escapeHtml(fmtDate(m.as_of_date))}</strong>
          </div>
        </div>
      </div>
      <div class="merchant-aside">
        <div class="mini-stat">
          <span>Doanh thu tháng (hồ sơ)</span>
          <strong>${escapeHtml(fmtVnd(m.monthly_gmv_vnd))}</strong>
        </div>
        <div class="mini-stat">
          <span>Biểu phí VPBank tham chiếu</span>
          <strong>Hiệu lực ${escapeHtml(fmtDate(advisory.fee_schedule_effective_from))}</strong>
        </div>
        <div class="mini-stat">
          <span>Tiền tệ &amp; đơn vị</span>
          <strong>${escapeHtml(m.currency || "VND")} · số nguyên</strong>
        </div>
      </div>`;
  }

  function renderKpis(report) {
    const t = report.totals;
    const activeChannels = report.by_channel.filter((row) => row.order_count > 0).length;
    const risk = report.risk_summary || {};
    const topChannel = risk.highest_risk_channel;
    const topProvider = risk.highest_risk_provider;

    const cards = [
      {
        tone: "brand",
        label: "Tổng doanh thu (GMV)",
        value: escapeHtml(fmtVnd(t.gmv_vnd)),
        sub: `${escapeHtml(t.order_count)} đơn · ${escapeHtml(activeChannels)} kênh có giao dịch`,
      },
      {
        tone: "warn",
        label: "Exposure đang mở",
        value: `<span class="${exposureClass(t.open_exposure_vnd)}">${escapeHtml(fmtSignedVnd(t.open_exposure_vnd))}</span>`,
        sub:
          `Đang thiếu <strong class="text-danger">+${escapeHtml(fmtVnd(t.shortfall_vnd))}</strong>` +
          ` · Giữ thừa <strong class="text-info">−${escapeHtml(fmtVnd(t.overage_vnd))}</strong>`,
      },
      {
        tone: "danger",
        label: "Ca ngoại lệ",
        value: `${escapeHtml(t.exception_count)}/${escapeHtml(t.order_count)}`,
        sub: `Tỷ lệ ${escapeHtml(fmtPct(t.exception_rate_pct))} · ${escapeHtml(t.in_transit_count)} đơn trong hạn (IN_TRANSIT)`,
      },
      {
        tone: "brand",
        label: "Net hợp đồng",
        value: escapeHtml(fmtVnd(t.expected_net_vnd)),
        sub: `Thực nhận ${escapeHtml(fmtVnd(t.actual_received_vnd))} · Chênh lệch ${escapeHtml(fmtSignedVnd(t.net_gap_vnd))}`,
      },
      {
        tone: "muted",
        label: "Phí theo hợp đồng",
        value: escapeHtml(fmtVnd(t.contract_fee_vnd)),
        sub: `Tỷ lệ phí ${escapeHtml(fmtPct(t.fee_rate_pct))} trên GMV`,
      },
      {
        tone: "danger",
        label: "Kênh rủi ro nhất",
        value: topChannel ? escapeHtml(topChannel.channel_label) : "Không có",
        valueClass: topChannel ? "text-danger" : "text-muted",
        sub: topChannel
          ? `${escapeHtml(topChannel.channel_code)} · exposure ${escapeHtml(fmtSignedVnd(topChannel.open_exposure_vnd))}` +
            (topProvider ? ` · cổng ${escapeHtml(topProvider.provider_code)}` : "")
          : "Chưa phát hiện ngoại lệ trong kỳ",
      },
    ];

    byId("kpi-grid").innerHTML = cards
      .map(
        (card) => `
        <article class="kpi-card tone-${card.tone}">
          <span class="kpi-label">${card.label}</span>
          <span class="kpi-value ${card.valueClass || ""}">${card.value}</span>
          <span class="kpi-sub">${card.sub}</span>
        </article>`
      )
      .join("");
  }

  function renderChannelChart(report) {
    const rows = report.by_channel
      .filter((row) => row.order_count > 0)
      .slice()
      .sort((a, b) => b.gmv_vnd - a.gmv_vnd);
    const container = byId("channel-chart");
    if (!rows.length) {
      container.innerHTML = `<div class="empty-state">Chưa có đơn hàng trong kỳ để vẽ biểu đồ.</div>`;
      return;
    }
    const maxGmv = Math.max(...rows.map((row) => Number(row.gmv_vnd) || 0), 1);
    const maxRisk = Math.max(...rows.map((row) => Number(row.risk_exposure_vnd) || 0), 1);
    const hasRisk = rows.some((row) => Number(row.risk_exposure_vnd) > 0);

    let html = `<div class="chart-legend"><span><i class="dot dot-gmv"></i>GMV theo kênh</span>`;
    if (hasRisk) {
      html += `<span><i class="dot dot-risk"></i>Exposure mở (gộp thiếu + thừa)</span>`;
    }
    html += `</div>`;

    for (const row of rows) {
      const gmvWidth = Math.max(2, (Number(row.gmv_vnd) / maxGmv) * 100);
      const riskWidth = hasRisk ? Math.max(0, (Number(row.risk_exposure_vnd) / maxRisk) * 100) : 0;
      const title =
        `${row.channel_label} (${row.channel_code}): GMV ${fmtVnd(row.gmv_vnd)}, ` +
        `tỷ trọng ${fmtPct(row.share_pct)}, exposure mở ${fmtSignedVnd(row.open_exposure_vnd)}, ` +
        `${row.exception_count} ngoại lệ`;
      html += `
        <div class="bar-row" title="${escapeHtml(title)}">
          <div class="bar-label">
            <strong>${escapeHtml(row.channel_label)}</strong>
            <span>${escapeHtml(row.channel_code)}</span>
          </div>
          <div class="bar-tracks">
            <div class="bar-track"><div class="bar-fill bar-gmv" style="width:${gmvWidth.toFixed(1)}%"></div></div>
            ${hasRisk ? `<div class="bar-track bar-track-thin"><div class="bar-fill bar-risk" style="width:${riskWidth.toFixed(1)}%"></div></div>` : ""}
          </div>
          <div class="bar-values">
            <strong>${escapeHtml(fmtCompactVnd(row.gmv_vnd))}</strong>
            <span>${escapeHtml(fmtPct(row.share_pct))} · ${escapeHtml(row.exception_count)} lỗi</span>
          </div>
        </div>`;
    }
    container.innerHTML = html;
  }

  function renderChannelTable(report) {
    const rows = report.by_channel
      .filter((row) => row.order_count > 0)
      .slice()
      .sort((a, b) => b.gmv_vnd - a.gmv_vnd);
    byId("channel-caption").textContent =
      `Ngày chốt ${fmtDate(report.merchant.as_of_date)} · ${rows.length} kênh có giao dịch`;
    byId("channel-table-body").innerHTML = rows
      .map((row) => {
        const reasons = Object.entries(row.by_reason || {})
          .map(([code, value]) => `<span class="badge badge-subtle" title="${escapeHtml(code)}">${escapeHtml(code)} ×${escapeHtml(value.count)}</span>`)
          .join(" ");
        return `
          <tr>
            <td>
              <div class="cell-title">${escapeHtml(row.channel_label)}</div>
              <code>${escapeHtml(row.channel_code)}</code>
            </td>
            <td class="num">${escapeHtml(row.order_count)}</td>
            <td class="num">${escapeHtml(fmtVnd(row.gmv_vnd))}</td>
            <td class="num">${escapeHtml(fmtPct(row.share_pct))}</td>
            <td class="num">${escapeHtml(fmtVnd(row.expected_net_vnd))}</td>
            <td class="num">${escapeHtml(fmtVnd(row.actual_received_vnd))}</td>
            <td class="num ${exposureClass(row.open_exposure_vnd)}">${escapeHtml(fmtSignedVnd(row.open_exposure_vnd))}</td>
            <td class="num">
              <span class="badge badge-${row.risk_level}">${escapeHtml(row.exception_count)}/${escapeHtml(row.order_count)} · ${escapeHtml(fmtPct(row.exception_rate_pct))}</span>
              ${reasons ? `<div class="reason-list">${reasons}</div>` : ""}
            </td>
          </tr>`;
      })
      .join("");
  }

  function renderProviderTable(report) {
    const rows = report.by_provider || [];
    byId("provider-caption").textContent = `${rows.length} cổng · tổng hợp ${report.totals.order_count} đơn`;
    byId("provider-table-body").innerHTML = rows
      .map((row) => {
        const reasons = Object.entries(row.by_reason || {})
          .map(([code, value]) => `<span class="badge badge-subtle" title="${escapeHtml(code)}">${escapeHtml(code)} ×${escapeHtml(value.count)}</span>`)
          .join(" ");
        return `
          <tr>
            <td>
              <div class="cell-title">${escapeHtml(row.provider_name)}</div>
              <code>${escapeHtml(row.provider_code)}</code>
            </td>
            <td>
              <div class="cell-title">${escapeHtml(row.channel_label)}</div>
              <code>${escapeHtml(row.channel_code)}</code>
            </td>
            <td class="num">${escapeHtml(row.order_count)}</td>
            <td class="num">${escapeHtml(fmtVnd(row.gmv_vnd))}</td>
            <td class="num">${escapeHtml(fmtPct(row.share_pct))}</td>
            <td class="num">
              <span class="badge badge-${row.risk_level}">${escapeHtml(row.exception_count)}/${escapeHtml(row.order_count)}</span>
              ${reasons ? `<div class="reason-list">${reasons}</div>` : ""}
            </td>
            <td class="num">${escapeHtml(fmtPct(row.exception_rate_pct))}</td>
            <td class="num ${exposureClass(row.open_exposure_vnd)}">${escapeHtml(fmtSignedVnd(row.open_exposure_vnd))}</td>
          </tr>`;
      })
      .join("");
  }

  function renderAdvisory(report) {
    const advisory = report.advisory;
    const primary = advisory.primary_recommendation || { summary: "", key_reasons: [] };
    const isReady = advisory.status === "OK";

    byId("primary-recommendation").innerHTML = `
      <div class="primary-rec-head">
        <div>
          <span class="eyebrow">Khuyến nghị tổng thể</span>
          <h3>${isReady ? "Phương án tối ưu kênh thu tiền" : "Khuyến nghị đang bị khóa bởi Consent Gate"}</h3>
        </div>
        <span class="badge ${isReady ? "badge-low" : "badge-high"}">${escapeHtml(isReady ? "Sẵn sàng khuyến nghị" : advisory.status)}</span>
      </div>
      <p class="rec-summary">${escapeHtml(primary.summary)}</p>
      <ul class="reason-bullets">
        ${(primary.key_reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}
      </ul>`;

    const products = advisory.recommended_products || [];
    byId("product-cards").innerHTML = products.length
      ? products
          .map(
            (product) => `
          <article class="product-card">
            <div class="product-top">
              <span class="rank-pill">#${escapeHtml(product.priority_rank)}</span>
              <span class="badge badge-published">${escapeHtml(product.fee_basis_label)}</span>
            </div>
            <h3>${escapeHtml(product.product_name)}</h3>
            <code>${escapeHtml(product.product_code)}</code>
            <div class="product-fee">${escapeHtml(product.fee_display)}</div>
            <p class="product-fit">${escapeHtml(product.fit_reason)}</p>
            <dl class="product-meta">
              <div><dt>Phí đã công bố</dt><dd>${escapeHtml(product.published_fee_detail)}</dd></div>
              <div><dt>Quyết toán (tham chiếu)</dt><dd>${escapeHtml(product.settlement_sla)}</dd></div>
              <div><dt>Ghi chú ưu đãi</dt><dd>${escapeHtml(product.promo_note)}</dd></div>
            </dl>
            <p class="assumption-inline"><strong>Giả định minh họa:</strong> ${escapeHtml(product.assumption_note)}</p>
          </article>`
          )
          .join("")
      : `<div class="empty-state">Chưa có sản phẩm VPBank nào được đề xuất. Bật consent <code>VPBANK_PRODUCT_FIT</code> để xem khuyến nghị sản phẩm.</div>`;

    const channelRecs = advisory.channel_recommendations || [];
    byId("channel-rec-body").innerHTML = channelRecs
      .map((item) => {
        const alternatives = (item.recommended_product_codes || []).slice(1);
        return `
          <tr>
            <td>
              <div class="cell-title">${escapeHtml(item.channel_label)}</div>
              <code>${escapeHtml(item.channel_code)}</code>
            </td>
            <td><span class="badge badge-${item.risk_level}">${escapeHtml(item.risk_label)}</span></td>
            <td class="num">
              ${escapeHtml(fmtPct(item.share_pct))}
              <div class="cell-sub">${escapeHtml(item.exception_count)} ngoại lệ · ${escapeHtml(fmtSignedVnd(item.open_exposure_vnd))}</div>
            </td>
            <td>
              <div class="cell-title">${escapeHtml(item.recommended_flow)}</div>
              <div class="cell-sub">${escapeHtml(item.rationale)}</div>
            </td>
            <td>
              <div class="product-ref">
                <strong>${escapeHtml(item.primary_product_name)}</strong>
                <span class="badge ${item.in_merchant_plan ? "badge-low" : "badge-neutral"}">${item.in_merchant_plan ? "Trong kế hoạch ưu tiên" : "Phương án bổ sung"}</span>
              </div>
              <div class="cell-sub">
                <code>${escapeHtml(item.primary_product_code)}</code> · ${escapeHtml(item.primary_fee_display)}
                ${alternatives.length ? ` · Dự phòng: ${alternatives.map(escapeHtml).join(", ")}` : ""}
                ${!item.in_merchant_plan && item.plan_match_product_code ? ` · Ưu tiên tổng thể: ${escapeHtml(item.plan_match_product_code)}` : ""}
              </div>
              <div class="cell-sub">${escapeHtml(item.assumption_note)}</div>
            </td>
          </tr>`;
      })
      .join("");

    byId("published-fee-box").innerHTML = `
      <h4>Biểu phí VPBank đã công bố</h4>
      <p>${escapeHtml(advisory.published_fee_schedule)}</p>`;

    const sources = Array.isArray(advisory.source_documents) ? advisory.source_documents : [];
    byId("assumption-box").innerHTML = `
      <h4>Phần là giả định minh họa (cần VPBank xác nhận)</h4>
      <ul>${(advisory.assumption_notes || []).map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul>
      <p class="source-line">Nguồn: ${sources.map(escapeHtml).join(" · ")}</p>`;
  }

  function renderConsentDetail(report) {
    const advisory = report.advisory;
    const lending = report.lending_consent;
    const fitOn = Boolean(advisory.consent_granted);

    const fitBox = `
      <div class="consent-box ${fitOn ? "consent-on" : "consent-off"}">
        <div class="consent-head">
          <div>
            <span class="eyebrow">Consent Gate · VPBANK_PRODUCT_FIT</span>
            <h3>${fitOn ? "Đã bật — được phép tư vấn sản phẩm VPBank" : "Đang tắt — khóa toàn bộ khuyến nghị sản phẩm"}</h3>
          </div>
          <span class="badge ${fitOn ? "badge-low" : "badge-high"}">${fitOn ? "Đang bật" : "Đang khóa"}</span>
        </div>
        <p class="cell-sub">Scope này kiểm soát việc dùng dữ liệu cửa hàng để gợi ý sản phẩm VPBank (MerchantQR, POS/SmartPOS, SoftPOS, EcomPay).</p>
        ${fitOn ? "" : `<div class="consent-actions"><button class="btn btn-primary" type="button" data-consent-scope="VPBANK_PRODUCT_FIT" data-consent-granted="true">Bật VPBANK_PRODUCT_FIT</button></div>`}
      </div>`;

    const verifiedRevenue =
      typeof lending.verified_revenue_for_lending === "number"
        ? fmtVnd(lending.verified_revenue_for_lending)
        : null;

    const lendingBox = `
      <div class="consent-box ${lending.granted ? "consent-on" : "consent-off"}">
        <div class="consent-head">
          <div>
            <span class="eyebrow">Consent Gate · SME_LENDING_VERIFIED_REVENUE</span>
            <h3>${lending.granted ? "Đã mở — được chia sẻ doanh thu xác thực cho SME Lending" : "Đang khóa — chưa chia sẻ doanh thu xác thực cho SME Lending"}</h3>
          </div>
          <span class="badge ${lending.granted ? "badge-low" : "badge-high"}">${lending.granted ? "Đã opt-in" : "Đang khóa"}</span>
        </div>
        <p class="cell-sub">${escapeHtml(lending.policy)}</p>
        ${
          verifiedRevenue !== null
            ? `<div class="verified-box">
                 <span>Doanh thu xác thực khả dụng cho SME Lending</span>
                 <strong>${escapeHtml(verifiedRevenue)}</strong>
                 <small>= monthly_gmv_vnd − leakage_vnd (cùng công thức /rm/portfolio)</small>
               </div>`
            : `<div class="locked-box">Doanh thu xác thực cho SME Lending bị ẩn cho tới khi merchant opt-in.</div>`
        }
        <div class="consent-actions">
          <button class="btn ${lending.granted ? "btn-danger-outline" : "btn-primary"}" type="button"
            data-consent-scope="SME_LENDING_VERIFIED_REVENUE"
            data-consent-granted="${lending.granted ? "false" : "true"}">
            ${lending.granted ? "Thu hồi quyền SME Lending" : "Cấp quyền SME Lending"}
          </button>
        </div>
      </div>`;

    byId("consent-detail").innerHTML = `
      <div class="consent-form-row">
        <label for="consent-actor">
          <span>Người thực hiện thay đổi consent (actor)</span>
          <input id="consent-actor" type="text" maxlength="80" placeholder="VD: Trần Minh Anh" autocomplete="name">
        </label>
        <p class="cell-sub">Mọi thay đổi consent đều được ghi vào audit log bất biến. Tên người thực hiện là bắt buộc.</p>
      </div>
      ${fitBox}
      ${lendingBox}`;
  }

  async function handleConsentClick(button) {
    if (button.disabled) return;
    const actorInput = byId("consent-actor");
    const actor = actorInput ? actorInput.value.trim() : "";
    if (actor.length < 2) {
      showToast("Vui lòng nhập tên người thực hiện consent (tối thiểu 2 ký tự).", "error");
      if (actorInput) {
        actorInput.focus();
        actorInput.classList.add("input-error");
      }
      return;
    }
    const scope = button.dataset.consentScope;
    const granted = button.dataset.consentGranted === "true";
    const originalText = button.textContent.trim();
    button.disabled = true;
    button.textContent = "Đang cập nhật…";
    try {
      await apiFetch(`/merchants/${encodeURIComponent(state.merchantId)}/consent`, {
        method: "POST",
        body: JSON.stringify({ scope, granted, actor }),
      });
      showToast(`${granted ? "Đã cấp" : "Đã thu hồi"} quyền ${scope} cho ${state.merchantId}.`, "success");
      await loadReport();
    } catch (error) {
      button.disabled = false;
      button.textContent = originalText;
      showToast(`Không cập nhật được consent: ${error.message}`, "error");
    }
  }

  function wireEvents() {
    byId("merchant-select").addEventListener("change", (event) => {
      state.merchantId = event.target.value;
      loadReport();
    });
    byId("refresh-btn").addEventListener("click", () => loadReport());
    byId("report").addEventListener("click", (event) => {
      const button = event.target.closest("[data-consent-scope]");
      if (button) {
        handleConsentClick(button);
      }
    });
    byId("report").addEventListener("input", (event) => {
      if (event.target && event.target.id === "consent-actor") {
        event.target.classList.remove("input-error");
      }
    });
  }

  async function init() {
    wireEvents();
    await loadMerchants();
    await loadReport();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

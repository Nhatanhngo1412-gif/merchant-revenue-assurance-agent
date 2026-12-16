/* RevGuard Unified Banking Web App — Sprint 2 (Official 2,400-order / 22-root-cause platform) */
(() => {
  "use strict";

  const state = {
    overview: null,
    roles: [],
    merchants: [],
    role: "merchant_accountant",
    merchantId: "MCH-018",
    activeView: "command",
    workspace: null,
    portfolio: null,
    approvals: [],
    auditEvents: [],
    // Filters
    orderQuery: "",
    orderPriority: "ALL",
    orderOnlyExc: true,
    orderRootCause: "ALL",
    orderChannel: "ALL",
    portfolioQuery: "",
    portfolioFilter: "ALL",
    auditOrderFilter: "",
    // Upload result
    uploadResult: null,
    // Drawer state
    drawerOrderId: null,
    drawerDetail: null,
    drawerInvestigation: null,
  };

  const ROLE_AVATARS = {
    merchant_accountant: "KT",
    merchant_owner: "CH",
    bank_rm: "RM",
    ops_auditor: "KA",
  };

  const AUDIT_ACTION_VI = {
    ai_order_investigated: { label: "AI điều tra chứng từ (chỉ đọc)", badge: "badge-p3" },
    order_investigated: { label: "AI điều tra đơn hàng", badge: "badge-p3" },
    approval_created: { label: "Tạo đề xuất xử lý mới", badge: "badge-p2" },
    approval_first_approved: { label: "Phê duyệt bước 1 (Maker)", badge: "badge-p3" },
    approval_second_approved: { label: "Phê duyệt bước 2 (Checker)", badge: "badge-ok" },
    approval_l1_approved: { label: "Phê duyệt bước 1 (Maker)", badge: "badge-p3" },
    approval_l2_approved: { label: "Phê duyệt bước 2 (Checker)", badge: "badge-ok" },
    approval_approved: { label: "Đã phê duyệt đề xuất", badge: "badge-ok" },
    approval_rejected: { label: "Từ chối đề xuất", badge: "badge-p0" },
    approval_closed: { label: "Đóng hồ sơ kèm chứng từ", badge: "badge-ok" },
    consent_updated: { label: "Cập nhật quyền chia sẻ dữ liệu", badge: "badge-purple" },
    consent_granted: { label: "Chủ cửa hàng cấp quyền chia sẻ", badge: "badge-ok" },
    consent_revoked: { label: "Chủ cửa hàng thu hồi quyền", badge: "badge-p1" },
    consent_modify_denied: { label: "Chặn đổi Consent trái quyền (403)", badge: "badge-p0" },
    cross_tenant_blocked: { label: "Chặn truy cập chéo cửa hàng (403)", badge: "badge-p0" },
    file_ingested: { label: "Nạp bảng kê CSV / Excel", badge: "badge-neutral" },
  };

  const APPROVAL_STATUS_VI = {
    PENDING: { label: "Chờ duyệt bước 1", cls: "badge-p2" },
    AWAITING_SECOND_APPROVER: { label: "Chờ duyệt bước 2 (Độc lập)", cls: "badge-p1" },
    APPROVED: { label: "Đã duyệt · Chờ mã chứng từ đóng", cls: "badge-p3" },
    CLOSED: { label: "Đã đóng hồ sơ", cls: "badge-ok" },
    REJECTED: { label: "Đã từ chối", cls: "badge-p0" },
  };

  const CONSENT_META = {
    RECONCILIATION: {
      title: "Đối soát giao dịch & sao kê",
      desc: "Cho phép RevGuard tổng hợp dữ liệu bán hàng, thanh toán và sao kê để phát hiện thất thoát.",
    },
    VPBANK_PRODUCT_FIT: {
      title: "Gợi ý gói thu hộ VPBank",
      desc: "Phân tích rò rỉ theo 6 kênh để tư vấn gói MerchantQR, SmartPOS, SoftPOS hoặc EcomPay.",
    },
    SME_LENDING_VERIFIED_REVENUE: {
      title: "Chia sẻ doanh thu xác thực vay SME",
      desc: "Luôn khóa mặc định. Chỉ mở khóa con số doanh thu đã đối soát cho VPBank RM khi Chủ cửa hàng đồng ý.",
    },
  };

  // ===== UTILITIES =====
  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtVnd(amount) {
    const n = Number(amount || 0);
    const sign = n < 0 ? "-" : "";
    return `${sign}${Math.abs(Math.round(n)).toLocaleString("vi-VN")}đ`;
  }

  function fmtShortVnd(amount) {
    const n = Math.abs(Number(amount || 0));
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} tỷ`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} tr`;
    if (n >= 1_000) return `${Math.round(n / 1_000)} nghìn`;
    return `${n}đ`;
  }

  function fmtDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return esc(iso);
    const pad = (x) => String(x).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function currentRoleObj() {
    return state.roles.find((r) => r.role === state.role) || state.roles[0] || {
      role: "merchant_accountant",
      label_vi: "Kế toán cửa hàng",
      actor_name: "Nguyễn Lan Anh (Kế toán)",
      portal: "merchant",
      permissions: {},
    };
  }

  function showToast(message, type = "ok") {
    const stack = document.getElementById("toast-stack");
    const el = document.createElement("div");
    el.className = `toast ${type === "error" ? "error" : type === "warn" ? "warn" : ""}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4500);
  }

  async function apiFetch(path, options = {}) {
    const roleObj = currentRoleObj();
    const headers = Object.assign(
      {
        "X-RevGuard-Role": state.role,
        "X-RevGuard-Merchant": state.merchantId,
        "X-RevGuard-Actor": encodeURIComponent(roleObj.actor_name),
      },
      options.headers || {}
    );
    if (options.body && !(options.body instanceof FormData) && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
      options = { ...options, body: JSON.stringify(options.body) };
    }
    const resp = await fetch(path, { ...options, headers });
    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { detail: text };
    }
    if (!resp.ok) {
      const err = new Error(data.detail || `Lỗi máy chủ (${resp.status})`);
      err.status = resp.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ===== NAVIGATION & SHELL =====
  function navItemsForRole(role) {
    const kpis = state.workspace?.kpis;
    const excBadge = kpis ? kpis.exception_orders : null;
    const pendBadge = kpis ? kpis.pending_approvals : null;
    const amlBadge = role === "bank_rm" || role === "ops_auditor"
      ? (state.portfolio?.total_aml_alerts ?? state.overview?.total_aml_alerts)
      : (kpis?.aml_alert_count ?? null);

    if (role === "bank_rm") {
      return [
        { section: "Cổng QHKH VPBank" },
        { id: "portfolio", label: "Danh mục 40 cửa hàng", badge: "40" },
        { id: "aml", label: "Cảnh báo AML & Dòng tiền", badge: amlBadge, danger: true },
        { section: "Hồ sơ cửa hàng đang xem" },
        { id: "command", label: "Tổng quan cửa hàng", badge: null },
        { id: "exceptions", label: "Chi tiết đơn & Ngoại lệ", badge: excBadge },
        { id: "governance", label: "Consent & Nhật ký kiểm toán", badge: null },
      ];
    }
    if (role === "ops_auditor") {
      return [
        { section: "Kiểm toán & Giám sát" },
        { id: "governance", label: "Nhật ký & Kiểm toán bất biến", badge: null },
        { id: "approvals", label: "Giám sát Phê duyệt 2 cấp", badge: pendBadge },
        { id: "portfolio", label: "Tổng quan 40 cửa hàng", badge: "40" },
        { id: "aml", label: "Cảnh báo AML & Gian lận", badge: amlBadge, danger: true },
        { section: "Kiểm tra đơn lẻ" },
        { id: "exceptions", label: "Tra cứu 22 nhóm lỗi", badge: excBadge },
      ];
    }
    // Merchant Accountant & Merchant Owner
    return [
      { section: "Vận hành đối soát" },
      { id: "command", label: "Tổng quan & Đối soát", badge: null },
      { id: "exceptions", label: "Đơn hàng & 22 nhóm lỗi", badge: excBadge, danger: excBadge > 0 },
      { id: "approvals", label: "Phê duyệt 2 cấp", badge: pendBadge, danger: pendBadge > 0 },
      { section: "Rủi ro & Nạp dữ liệu" },
      { id: "aml", label: "Dòng tiền phi doanh thu & AML", badge: amlBadge, danger: amlBadge > 0 },
      { id: "upload", label: "Tải bảng kê CSV / Excel", badge: null },
      { section: "Bảo mật & Kiểm toán" },
      { id: "governance", label: "Consent vay SME & Kiểm toán", badge: null },
    ];
  }

  function navIcon(id) {
    const icons = {
      command: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
      exceptions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      approvals: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
      aml: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
      upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
      portfolio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>',
      governance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    };
    return icons[id] || icons.command;
  }

  function renderChrome() {
    const roleObj = currentRoleObj();
    const curMerchant = state.merchants.find((m) => m.merchant_id === state.merchantId);

    // Portal pill in sidebar
    const kickerMap = {
      merchant: "MERCHANT PORTAL",
      bank_rm: "VPBANK RM PORTAL",
      audit: "AUDIT & COMPLIANCE",
    };
    document.getElementById("portal-kicker").textContent = kickerMap[roleObj.portal] || "REVGUARD";
    document.getElementById("portal-name").textContent =
      roleObj.portal === "bank_rm"
        ? "Danh mục 40 Cửa hàng"
        : (curMerchant ? curMerchant.merchant_name : state.merchantId);
    document.getElementById("portal-sub").textContent =
      roleObj.portal === "bank_rm"
        ? `Đang chọn: ${curMerchant ? curMerchant.merchant_name : state.merchantId}`
        : `${roleObj.label_vi} · ${state.merchantId}`;

    // Role button in topbar
    document.getElementById("role-avatar").textContent = ROLE_AVATARS[state.role] || "RG";
    document.getElementById("role-label").textContent = roleObj.label_vi;
    document.getElementById("role-actor").textContent = `${roleObj.actor_name.split("(")[0].trim()} · Đổi vai trò ▾`;

    if (state.overview) {
      document.getElementById("sidebar-engine-stat").textContent =
        `${state.overview.total_orders.toLocaleString("vi-VN")} đơn · ${state.overview.active_root_causes}/${state.overview.total_root_causes} mã · ${state.overview.practice_matched}/${state.overview.practice_total} chuẩn`;
    }

    // Sidebar nav items
    const navEl = document.getElementById("sidebar-nav");
    const items = navItemsForRole(state.role);
    navEl.innerHTML = items
      .map((it) => {
        if (it.section) {
          return `<div class="nav-section-label">${esc(it.section)}</div>`;
        }
        const active = it.id === state.activeView ? "active" : "";
        const badgeHtml =
          it.badge !== null && it.badge !== undefined && Number(it.badge) > 0
            ? `<span class="nav-badge ${it.danger ? "danger" : ""}">${esc(it.badge)}</span>`
            : "";
        return `<button class="nav-item ${active}" data-view="${esc(it.id)}" type="button">${navIcon(it.id)}<span>${esc(it.label)}</span>${badgeHtml}</button>`;
      })
      .join("");

    navEl.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView(btn.dataset.view);
      });
    });

    // Update topbar title per view (concise so it never clips on 1024-1440px viewports)
    const titles = {
      command: ["Tổng quan & Đối soát", `${curMerchant ? curMerchant.merchant_name : state.merchantId} · Kỳ 01/09/2026 – 02/12/2026`],
      exceptions: ["Đơn hàng & 22 Nhóm Lỗi", "Lõi tính toán số nguyên VND · Bấm từng đơn để AI điều tra chứng từ"],
      approvals: ["Phê duyệt 2 cấp (Maker-Checker)", "Bắt buộc 2 người duyệt độc lập khi lệch > 1 triệu, lỗi P0 hoặc sửa sổ"],
      aml: ["Dòng tiền phi doanh thu & AML", "Phân loại riêng tiền nạp vốn, chuyển khoản thiếu mã và rủi ro thẻ"],
      upload: ["Tải bảng kê CSV / Excel", "Chuẩn hóa khóa nối, ước tính phí hợp đồng tức thì và lưu kiểm toán"],
      portfolio: ["Danh mục 40 Cửa hàng", "Phân tích rò rỉ 6 kênh, tư vấn gói VPBank và mở khóa vay SME"],
      governance: ["Consent & Nhật ký Kiểm toán", "Nghị định 13/2023/NĐ-CP · Nhật ký chỉ ghi thêm khóa ở mức CSDL"],
    };
    const [h1, sub] = titles[state.activeView] || titles.command;
    document.getElementById("topbar-title").textContent = h1;
    document.getElementById("topbar-subtitle").textContent = sub;

    // Hide single-merchant selector on 40-merchant portfolio view for clean topbar spacing
    const msWrap = document.getElementById("merchant-selector-wrap");
    if (msWrap) {
      msWrap.style.display = state.activeView === "portfolio" ? "none" : "flex";
    }
  }

  function renderMerchantSelect() {
    const sel = document.getElementById("merchant-select");
    sel.innerHTML = state.merchants
      .map(
        (m) =>
          `<option value="${esc(m.merchant_id)}" ${m.merchant_id === state.merchantId ? "selected" : ""}>${esc(m.merchant_id)} — ${esc(m.merchant_name)} (${m.exception_orders} lỗi)</option>`
      )
      .join("");
  }

  function renderRoleModal() {
    const box = document.getElementById("role-cards");
    box.innerHTML = state.roles
      .map(
        (r) => `
      <button class="role-card ${r.role === state.role ? "selected" : ""}" data-role="${esc(r.role)}" type="button">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong>${esc(r.label_vi)}</strong>
          ${r.role === state.role ? '<span class="badge badge-ok">Đang dùng</span>' : ""}
        </div>
        <div class="role-actor">${esc(r.actor_name)}</div>
        <p>${esc(r.scope_desc)}</p>
      </button>`
      )
      .join("");

    box.querySelectorAll(".role-card").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextRole = btn.dataset.role;
        closeRoleModal();
        await setRole(nextRole);
      });
    });
  }

  function openRoleModal() {
    renderRoleModal();
    const bd = document.getElementById("role-modal-backdrop");
    bd.classList.add("open");
    bd.setAttribute("aria-hidden", "false");
  }

  function closeRoleModal() {
    const bd = document.getElementById("role-modal-backdrop");
    bd.classList.remove("open");
    bd.setAttribute("aria-hidden", "true");
  }

  // ===== DATA LOADING =====
  async function loadCurrentData() {
    const promises = [];
    promises.push(
      apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/workspace`).then((d) => {
        state.workspace = d;
      })
    );
    promises.push(
      apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/approvals`).then((d) => {
        state.approvals = d.approvals || [];
      })
    );
    promises.push(
      apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/audit?limit=80`).then((d) => {
        state.auditEvents = d.events || [];
      })
    );
    if (state.role === "bank_rm" || state.role === "ops_auditor") {
      promises.push(
        apiFetch("/v2/portfolio").then((d) => {
          state.portfolio = d;
        })
      );
    }
    await Promise.all(promises);
  }

  async function setRole(nextRole) {
    state.role = nextRole;
    if (nextRole === "bank_rm") {
      state.activeView = "portfolio";
    } else if (nextRole === "ops_auditor") {
      state.activeView = "governance";
    } else if (state.activeView === "portfolio") {
      state.activeView = "command";
    }
    try {
      await loadCurrentData();
      renderChrome();
      renderView();
      showToast(`Đã chuyển sang vai trò: ${currentRoleObj().label_vi}`);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function switchView(viewId) {
    state.activeView = viewId;
    renderChrome();
    renderView();
  }

  // ===== SHARED WIDGETS =====
  const CHANNEL_COLORS = {
    cash: "#64748b",
    vietqr_transfer: "#0ea5e9",
    card: "#6366f1",
    ewallet: "#10b981",
    cod: "#f59e0b",
    marketplace: "#008744",
  };

  function renderChannelAnalytics(channels, totalGmv, clickable = false) {
    const maxVal = Math.max(1, ...channels.map((c) => Number(c.gmv_vnd || 0)));
    const sumGmv = Math.max(1, Number(totalGmv || channels.reduce((a, b) => a + Number(b.gmv_vnd || 0), 0)));
    const r = 64;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const slices = channels
      .filter((c) => Number(c.gmv_vnd || 0) > 0)
      .map((c) => {
        const val = Number(c.gmv_vnd || 0);
        const len = (val / sumGmv) * circ;
        const color = CHANNEL_COLORS[c.key] || "#008744";
        const seg = `<circle cx="88" cy="88" r="${r}" fill="none" stroke="${color}" stroke-width="18" stroke-dasharray="${Math.max(2, len - 2).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt"/>`;
        offset += len;
        return seg;
      })
      .join("");

    const bars = channels
      .map((c) => {
        const gmv = Number(c.gmv_vnd || 0);
        const leak = Number(c.leakage_vnd || 0);
        const color = CHANNEL_COLORS[c.key] || "#008744";
        const totalPct = Math.max(gmv > 0 ? 4 : 0, Math.round((gmv / maxVal) * 100));
        const leakPct = gmv > 0 ? Math.min(totalPct, Math.round((leak / maxVal) * 100)) : 0;
        const revPct = Math.max(0, totalPct - leakPct);
        const attr = clickable && gmv > 0 ? `data-filter-channel="${esc(c.key)}" title="Bấm để lọc đơn theo kênh ${esc(c.label)}"` : "";
        return `
        <div class="ch-row" ${attr}>
          <div class="ch-row-top">
            <span class="ch-name"><span class="ch-swatch" style="background:${color};"></span>${esc(c.label)} <span style="color:var(--text-muted);font-weight:400;">(${c.orders} đơn)</span></span>
            <div class="ch-metrics num">
              <span><strong>${fmtVnd(gmv)}</strong></span>
              <span style="color:${leak > 0 ? "var(--danger)" : "var(--text-muted)"};">${leak > 0 ? `Lệch <strong>${fmtVnd(leak)}</strong>` : "Khớp 100%"}</span>
            </div>
          </div>
          <div class="ch-track">
            <div class="ch-fill-rev" style="width:${revPct}%;background:${color};"></div>
            <div class="ch-fill-leak" style="width:${leakPct}%;"></div>
          </div>
        </div>`;
      })
      .join("");

    return `
      <div class="analytics-split">
        <div class="donut-box">
          <svg viewBox="0 0 176 176" aria-label="Biểu đồ tỷ trọng doanh thu 6 kênh">
            <circle cx="88" cy="88" r="${r}" fill="none" stroke="var(--surface-hover)" stroke-width="18"/>
            ${slices}
          </svg>
          <div class="donut-center">
            <span>Doanh thu</span>
            <strong class="num">${fmtShortVnd(sumGmv)}</strong>
          </div>
        </div>
        <div class="channel-bars">${bars}</div>
      </div>`;
  }

  function kpiIcon(kind) {
    const map = {
      wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
      bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M3 10h18"/><path d="M5 6l7-3 7 3"/><path d="M4 10v11"/><path d="M20 10v11"/><path d="M8 14v3"/><path d="M12 14v3"/><path d="M16 14v3"/></svg>',
      alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
      lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    };
    return map[kind] || map.wallet;
  }

  function priorityBadge(p) {
    const cls = {
      P0: "badge-p0",
      P1: "badge-p1",
      P2: "badge-p2",
      P3: "badge-p3",
      P4: "badge-p4",
    }[p] || "badge-neutral";
    return `<span class="badge ${cls}">${esc(p)}</span>`;
  }

  function exposureSpan(amt) {
    const n = Number(amt || 0);
    if (n > 0) return `<span class="num money-pos">+${fmtVnd(n)}</span>`;
    if (n < 0) return `<span class="num money-neg">${fmtVnd(n)}</span>`;
    return `<span class="num money-zero">0đ</span>`;
  }

  // ===== VIEW 1: COMMAND CENTER =====
  function renderCommandView() {
    const ws = state.workspace;
    if (!ws) return '<div class="empty-state">Đang tải dữ liệu...</div>';
    const k = ws.kpis;
    const ov = state.overview;
    const topExceptions = ws.orders.filter((o) => o.is_exception).slice(0, 8);

    const spotlightCards =
      state.merchantId === "MCH-018"
        ? `
          <div class="spotlight-row">
            <button class="spotlight-card" data-open-order="ORD-00047" type="button">
              <div class="spotlight-meta">
                <strong>ORD-00047 · COD quá hạn chưa nộp về</strong>
                <span>Đặt lễ 02/09 · J&T · Bấm mở Ngăn điều tra AI 8 công cụ</span>
              </div>
              <span class="badge badge-p1 num">+418.460đ →</span>
            </button>
            <button class="spotlight-card" data-open-order="ORD-02186" type="button">
              <div class="spotlight-meta">
                <strong>ORD-02186 · Tiền đang về trong hạn ân hạn</strong>
                <span>Đặt Thứ 7 · GHTK · Không báo lỗi giả (0đ chênh lệch)</span>
              </div>
              <span class="badge badge-p4">0đ · Trong hạn →</span>
            </button>
          </div>`
        : state.merchantId === "MCH-011"
        ? `
          <div class="spotlight-row">
            <button class="spotlight-card" data-open-order="ORD-00373" type="button">
              <div class="spotlight-meta">
                <strong>ORD-00373 · Thu trùng 2 lần qua VNPAY</strong>
                <span>Mức ưu tiên P0 (Tiền khách hàng) · Bắt buộc duyệt 2 cấp</span>
              </div>
              <span class="badge badge-p0 num">-922.807đ →</span>
            </button>
          </div>`
        : "";

    return `
      <div class="status-strip">
        <div class="status-strip-metrics">
          <span class="status-metric"><span class="dot"></span>Lõi số nguyên VND: <strong>${ov ? ov.compute_ms : "—"} ms</strong> (2.400 đơn)</span>
          <span class="status-metric">Tập luyện tập: <strong>${ov ? `${ov.practice_matched}/${ov.practice_total}` : "50/50"} chuẩn</strong></span>
          <span class="status-metric">COD đã giao: <strong>${ov ? `${ov.cod_delivered_checked}/145` : "145/145"}</strong></span>
          <span class="status-metric">Phân loại: <strong>22/22 nhóm lỗi</strong></span>
        </div>
        <button class="btn btn-sm btn-soft-brand" id="ribbon-view-all-btn" type="button">Toàn bộ ${k.total_orders} đơn →</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon brand">${kpiIcon("wallet")}</div>
            <span class="badge badge-ok">${k.total_orders} đơn</span>
          </div>
          <div>
            <div class="kpi-label">Tiền đúng hợp đồng</div>
            <div class="kpi-value num">${fmtVnd(k.expected_net_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>GMV ${fmtVnd(k.gmv_vnd)}</span><span>${esc(ws.merchant.industry_name)}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon info">${kpiIcon("bank")}</div>
            <span class="badge badge-p3">${esc(ws.merchant.bank_name)}</span>
          </div>
          <div>
            <div class="kpi-label">Thực nhận sao kê & quỹ</div>
            <div class="kpi-value num">${fmtVnd(k.actual_received_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>Tài khoản ${esc(ws.merchant.account_masked)}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon danger">${kpiIcon("alert")}</div>
            ${k.p0_count > 0 ? `<span class="badge badge-p0">${k.p0_count} ca P0</span>` : `<span class="badge badge-p1">${k.exception_orders} ngoại lệ</span>`}
          </div>
          <div>
            <div class="kpi-label">Tổng lệch cần xử lý</div>
            <div class="kpi-value num danger">${fmtVnd(k.open_exposure_abs_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>${k.pending_approvals} hồ sơ chờ duyệt</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon warn">${kpiIcon("check")}</div>
            <span class="badge ${ws.sme_lending.locked ? "badge-locked" : "badge-ok"}">${ws.sme_lending.locked ? "Vay SME: Khóa" : "Vay SME: Mở"}</span>
          </div>
          <div>
            <div class="kpi-label">Tỷ lệ khớp lệnh</div>
            <div class="kpi-value num brand">${esc(k.match_rate_pct)}%</div>
          </div>
          <div class="kpi-sub"><span>${k.matched_orders}/${k.total_orders} đơn sạch / trong hạn</span></div>
        </div>
      </div>

      ${spotlightCards}

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-wrap">
              <h2>Cơ cấu doanh thu & rò rỉ theo 6 kênh</h2>
              <p>Bấm vào từng kênh để lọc nhanh danh sách đơn · Đoạn đỏ biểu thị mức lệch cần xử lý</p>
            </div>
          </div>
          <div class="card-body">
            ${renderChannelAnalytics(ws.channels_6, k.gmv_vnd, true)}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-wrap">
              <h2>Cảnh báo Rủi ro & Tư vấn gói VPBank</h2>
              <p>Biểu phí tham chiếu 01/08/2026 & tín hiệu rủi ro ngân hàng</p>
            </div>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
            ${
              ws.fraud_flags.length
                ? ws.fraud_flags
                    .map(
                      (f) => `
                  <div class="alert-box ${esc(f.severity)}">
                    <div>
                      <strong>${esc(f.title)}</strong>
                      <div style="margin-top:2px;font-size:12.5px;">${esc(f.detail)}</div>
                    </div>
                  </div>`
                    )
                    .join("")
                : '<div class="alert-box brand"><div><strong>Chưa phát hiện dấu hiệu AML hay rủi ro gian lận thẻ bất thường.</strong></div></div>'
            }
            <div class="fit-list">
              ${ws.vpbank_fit
                .map(
                  (rec) => `
                <div class="fit-item">
                  <div class="fit-item-head">
                    <strong>${esc(rec.product)}</strong>
                    <span class="badge ${rec.priority === "Cao" ? "badge-ok" : "badge-neutral"}">Ưu tiên ${esc(rec.priority)}</span>
                  </div>
                  <p>${esc(rec.reason)}</p>
                  <small>${esc(rec.fee_note)}</small>
                </div>`
                )
                .join("")}
            </div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Hàng đợi ngoại lệ cần xử lý ưu tiên (${topExceptions.length}/${k.exception_orders} đơn)</h2>
            <p>Xếp theo thứ tự P0 (tiền khách hàng) → P1 → P2 → P3 · Bấm vào bất kỳ đơn nào để mở Ngăn điều tra AI</p>
          </div>
          <button class="btn btn-sm" id="goto-exceptions-btn" type="button">Xem toàn bộ danh sách →</button>
        </div>
        <div class="table-wrap">
          ${renderOrderTableHtml(topExceptions)}
        </div>
      </section>
    `;
  }

  function renderOrderTableHtml(orders) {
    if (!orders.length) {
      return '<div class="empty-state">Không có đơn hàng nào khớp bộ lọc hiện tại.</div>';
    }
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>Mã đơn</th>
            <th>Kênh & Đối tác</th>
            <th>Nguyên nhân phân loại</th>
            <th>Mức</th>
            <th class="right">Đúng hợp đồng</th>
            <th class="right">Thực nhận</th>
            <th class="right">Chênh lệch</th>
            <th>Phụ trách</th>
            <th class="right">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${orders
            .map(
              (o) => `
            <tr class="row-click" data-open-order="${esc(o.order_id)}">
              <td>
                <div class="mono" style="font-weight:700;color:#0f172a;">${esc(o.order_id)}</div>
                <div style="font-size:11.5px;color:#64748b;">${esc(o.order_time.slice(0, 10))}</div>
              </td>
              <td>
                <div style="font-weight:600;">${esc(o.provider_code)}</div>
                <div style="font-size:11.5px;color:#64748b;">${esc(o.channel_group_vi)}</div>
              </td>
              <td>
                <div style="font-weight:600;color:${o.is_exception ? "#0f172a" : "#166534"};">${esc(o.root_cause_name_vi)}</div>
                <div style="font-size:11.5px;color:#64748b;">${o.requires_two_approvers && o.is_exception ? "Bắt buộc duyệt 2 cấp" : (o.overdue_days > 0 ? `Quá hạn ${o.overdue_days} ngày` : "Trong chuẩn kiểm soát")}</div>
              </td>
              <td>${priorityBadge(o.priority)}</td>
              <td class="right num">${fmtVnd(o.contractual_net_vnd)}</td>
              <td class="right num">${fmtVnd(o.actual_received_vnd)}</td>
              <td class="right">${exposureSpan(o.open_exposure_vnd)}</td>
              <td><span style="font-size:12.5px;color:#334155;">${esc(o.default_owner_vi)}</span></td>
              <td class="right">
                <button class="btn btn-sm ${o.is_exception ? "btn-soft-brand" : ""}" data-open-order="${esc(o.order_id)}" type="button">AI Điều tra</button>
              </td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  // ===== VIEW 2: FULL ORDERS & 22 ROOT CAUSES =====
  function renderExceptionsView() {
    const ws = state.workspace;
    if (!ws) return '<div class="empty-state">Đang tải...</div>';

    let list = ws.orders;
    if (state.orderOnlyExc) list = list.filter((o) => o.is_exception);
    if (state.orderPriority !== "ALL") list = list.filter((o) => o.priority === state.orderPriority);
    if (state.orderRootCause !== "ALL") list = list.filter((o) => o.root_cause_code === state.orderRootCause);
    if (state.orderChannel !== "ALL") list = list.filter((o) => o.channel_group === state.orderChannel);
    if (state.orderQuery.trim()) {
      const ql = state.orderQuery.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.order_id.toLowerCase().includes(ql) ||
          o.channel_order_ref.toLowerCase().includes(ql) ||
          o.provider_code.toLowerCase().includes(ql) ||
          o.root_cause_name_vi.toLowerCase().includes(ql)
      );
    }

    const rcOptions = ws.root_cause_breakdown
      .map((r) => `<option value="${esc(r.code)}" ${state.orderRootCause === r.code ? "selected" : ""}>${esc(r.name_vi)} (${r.count})</option>`)
      .join("");

    return `
      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Danh sách đơn hàng của ${esc(ws.merchant.merchant_name)} (${list.length} đơn hiển thị)</h2>
            <p>Lọc theo mức ưu tiên P0–P4, nhóm nguyên nhân hoặc kênh thanh toán; bấm vào đơn để xem timeline 5 chặng và AI điều tra</p>
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="toolbar">
            <input class="input" id="order-search-input" type="search" placeholder="Tìm mã đơn, mã sàn, đối tác..." value="${esc(state.orderQuery)}" style="min-width:230px;">
            <select class="select" id="order-rc-select">
              <option value="ALL">Tất cả nguyên nhân (${ws.kpis.exception_orders} lỗi)</option>
              ${rcOptions}
            </select>
            <select class="select" id="order-ch-select">
              <option value="ALL">Tất cả 6 kênh</option>
              ${ws.channels_6
                .map((c) => `<option value="${esc(c.key)}" ${state.orderChannel === c.key ? "selected" : ""}>${esc(c.label)} (${c.orders})</option>`)
                .join("")}
            </select>
          </div>

          <div class="chip-bar" id="priority-chip-bar">
            <button class="chip ${state.orderOnlyExc && state.orderPriority === "ALL" ? "active" : ""}" data-exc="1" data-prio="ALL" type="button">Chỉ ngoại lệ (${ws.kpis.exception_orders})</button>
            <button class="chip ${!state.orderOnlyExc && state.orderPriority === "ALL" ? "active" : ""}" data-exc="0" data-prio="ALL" type="button">Tất cả đơn (${ws.kpis.total_orders})</button>
            ${["P0", "P1", "P2", "P3", "P4"]
              .map((p) => `<button class="chip ${state.orderPriority === p ? "active" : ""}" data-exc="${p === "P4" ? "0" : "1"}" data-prio="${p}" type="button">Mức ${p}</button>`)
              .join("")}
          </div>
        </div>
        <div class="table-wrap">
          ${renderOrderTableHtml(list.slice(0, 60))}
        </div>
      </section>
    `;
  }

  // ===== VIEW 3: MAKER-CHECKER APPROVALS =====
  function renderApprovalsView() {
    const roleObj = currentRoleObj();
    const canDecide = state.role === "merchant_accountant" || state.role === "merchant_owner";
    const cases = state.approvals;

    return `
      <div class="alert-box ${canDecide ? "brand" : "info"}">
        <div>
          <strong>Chính sách kiểm soát 2 cấp (Maker-Checker):</strong>
          Đề xuất vượt 1.000.000đ, liên quan tiền khách hàng (P0) hoặc sửa sổ kế toán yêu cầu <strong>2 người khác nhau duyệt độc lập</strong>.
          ${
            canDecide
              ? `Bạn đang đăng nhập với tư cách <strong>${esc(roleObj.actor_name)}</strong>. Để kiểm chứng chặn tự duyệt bước 2, hãy bấm duyệt bước 1 rồi thử bấm duyệt bước 2 cùng tài khoản — hoặc đổi sang <strong>Chủ cửa hàng</strong> để duyệt hợp lệ.`
              : `Vai trò <strong>${esc(roleObj.label_vi)}</strong> chỉ có quyền giám sát hàng đợi phê duyệt, không thể tự phê duyệt chi tiền/sửa sổ hộ cửa hàng.`
          }
        </div>
      </div>

      ${
        !cases.length
          ? '<div class="card"><div class="empty-state">Chưa có đề xuất phê duyệt nào cho cửa hàng này. Hãy mở một đơn ngoại lệ và bấm "Chạy AI Điều tra → Tạo đề xuất duyệt".</div></div>'
          : `<div style="display:flex;flex-direction:column;gap:14px;">
              ${cases.map((c) => renderApprovalCard(c, canDecide)).join("")}
            </div>`
      }
    `;
  }

  function renderApprovalCard(c, canDecide) {
    const st = APPROVAL_STATUS_VI[c.status] || { label: c.status, cls: "badge-neutral" };
    const prop = c.proposal || {};
    const stepText =
      c.required_approvers === 2
        ? `Cần 2 cấp duyệt · Bước 1: ${c.approver_1 || "Chưa duyệt"} · Bước 2: ${c.approver_2 || "Chưa duyệt"}`
        : `Cần 1 cấp duyệt · Người duyệt: ${c.approver_1 || "Chưa duyệt"}`;

    let actionControls = "";
    if (canDecide) {
      if (c.status === "PENDING" || c.status === "AWAITING_SECOND_APPROVER") {
        const isL2 = c.status === "AWAITING_SECOND_APPROVER";
        actionControls = `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <input class="input" id="note-${esc(c.approval_id)}" type="text" placeholder="Ghi chú duyệt hoặc lý do từ chối..." style="flex:1;min-width:220px;">
            <button class="btn btn-primary btn-sm" data-decide="approve" data-aid="${esc(c.approval_id)}" type="button">${isL2 ? "Duyệt độc lập bước 2" : "Phê duyệt bước 1"}</button>
            <button class="btn btn-soft-danger btn-sm" data-decide="reject" data-aid="${esc(c.approval_id)}" type="button">Từ chối</button>
          </div>`;
      } else if (c.status === "APPROVED") {
        actionControls = `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <input class="input mono" id="proof-${esc(c.approval_id)}" type="text" placeholder="Nhập mã chứng từ thực hiện (VD: UNC-VPB-2026-0047)" style="flex:1;min-width:240px;">
            <button class="btn btn-primary btn-sm" data-close-aid="${esc(c.approval_id)}" type="button">Xác nhận đóng hồ sơ</button>
          </div>`;
      } else if (c.status === "CLOSED") {
        actionControls = `<div style="margin-top:8px;font-size:12.5px;color:#166534;"><strong>Đã đóng hoàn tất</strong> · Mã chứng từ: <span class="mono">${esc(c.closure_proof_ref)}</span></div>`;
      }
    }

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${priorityBadge(prop.priority || "P2")}
            <strong class="mono">${esc(c.order_id)}</strong>
            <span style="font-weight:700;">${esc(c.root_cause_name_vi || prop.root_cause_summary || "Đề xuất xử lý")}</span>
            <span class="badge ${st.cls}">${esc(st.label)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <strong class="num" style="font-size:15px;">${fmtVnd(prop.amount_at_stake_vnd ?? Math.abs(c.open_exposure_vnd || 0))}</strong>
            <button class="btn btn-sm" data-open-order="${esc(c.order_id)}" type="button">Xem chứng từ</button>
          </div>
        </div>
        <div class="card-body">
          <div style="font-size:13px;color:#334155;">${esc(prop.draft_text || prop.recommended_action || "")}</div>
          <div style="margin-top:8px;font-size:12px;color:#64748b;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            <span><strong>Quy trình:</strong> ${esc(stepText)}</span>
            <span><strong>Bộ phận phụ trách:</strong> ${esc(c.default_owner_vi || prop.accountable_owner || "Kế toán")}</span>
            <span class="mono">Mã hồ sơ: ${esc(c.approval_id)}</span>
          </div>
          ${actionControls}
        </div>
      </article>`;
  }

  // ===== VIEW 4: AML, NON-SALES & ACQUIRER RISK =====
  function renderAmlView() {
    const isPortfolioScope = state.role === "bank_rm" || state.role === "ops_auditor";
    const lines = isPortfolioScope && state.portfolio
      ? state.portfolio.aml_feed
      : (state.workspace?.non_sales_lines || []);
    const flags = state.workspace?.fraud_flags || [];

    const topups = lines.filter((x) => x.category === "OWNER_TOPUP");
    const unid = lines.filter((x) => x.category === "UNIDENTIFIED_TRANSFER");

    return `
      <div class="kpi-grid">
        <div class="kpi-card accent-danger">
          <div class="kpi-label"><span>Bổ sung vốn / Tín hiệu AML</span><span class="badge badge-p0">Phân loại riêng</span></div>
          <div class="kpi-value num danger">${topups.length} giao dịch</div>
          <div class="kpi-sub">Tổng ${fmtVnd(topups.reduce((a, b) => a + Number(b.amount_vnd || 0), 0))} (không cộng vào doanh thu)</div>
        </div>
        <div class="kpi-card accent-warn">
          <div class="kpi-label"><span>Chuyển khoản thiếu mã đơn</span><span class="badge badge-p2">Khớp mờ</span></div>
          <div class="kpi-value num">${unid.length} giao dịch</div>
          <div class="kpi-sub">Tổng ${fmtVnd(unid.reduce((a, b) => a + Number(b.amount_vnd || 0), 0))}</div>
        </div>
        <div class="kpi-card accent-info">
          <div class="kpi-label"><span>Cảnh báo gian lận thẻ / hoàn tiền</span><span class="badge badge-p3">Acquirer Risk</span></div>
          <div class="kpi-value num">${flags.length} cảnh báo</div>
          <div class="kpi-sub">Đối chiếu theo thời hạn tranh chấp NHNN</div>
        </div>
        <div class="kpi-card accent-brand">
          <div class="kpi-label"><span>Tư vấn tách tài khoản VPBank</span><span class="badge badge-ok">NEO Biz</span></div>
          <div class="kpi-value" style="font-size:18px;">Tài khoản kinh doanh riêng</div>
          <div class="kpi-sub">Tách bạch dòng tiền cá nhân giúp minh bạch hồ sơ vay SME</div>
        </div>
      </div>

      ${
        flags.length
          ? `<div style="display:flex;flex-direction:column;gap:8px;">
              ${flags
                .map(
                  (f) => `<div class="alert-box ${esc(f.severity)}"><div><strong>${esc(f.title)}:</strong> ${esc(f.detail)}</div></div>`
                )
                .join("")}
            </div>`
          : ""
      }

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Danh sách dòng sao kê phi doanh thu & tín hiệu AML (${lines.length} dòng)</h2>
            <p>${isPortfolioScope ? "Tổng hợp toàn danh mục 40 cửa hàng" : `Phạm vi cửa hàng ${esc(state.workspace?.merchant?.merchant_name || state.merchantId)}`} · Đã tách khỏi doanh thu bán hàng nhưng vẫn lưu phân loại đầy đủ</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Mã sao kê</th>
                <th>Cửa hàng</th>
                <th>Ngày ghi có</th>
                <th>Phân loại</th>
                <th class="right">Số tiền</th>
                <th>Nội dung sao kê</th>
                <th>Khuyến nghị xử lý</th>
              </tr>
            </thead>
            <tbody>
              ${
                lines.length
                  ? lines
                      .map(
                        (n) => `
                    <tr>
                      <td class="mono">${esc(n.statement_line_id)}</td>
                      <td><strong>${esc(n.merchant_name)}</strong><div class="mono" style="font-size:11px;color:#64748b;">${esc(n.merchant_id)}</div></td>
                      <td class="num">${esc(n.booking_date)}</td>
                      <td><span class="badge ${n.aml_risk === "high" ? "badge-p0" : n.aml_risk === "medium" ? "badge-p2" : "badge-neutral"}">${esc(n.category_vi)}</span></td>
                      <td class="right num" style="font-weight:700;">${fmtVnd(n.amount_vnd)}</td>
                      <td style="font-size:12.5px;">${esc(n.description)}</td>
                      <td style="font-size:12px;color:#475569;max-width:280px;">${esc(n.advisory_vi)}</td>
                    </tr>`
                      )
                      .join("")
                  : '<tr><td colspan="7"><div class="empty-state">Không có dòng sao kê phi doanh thu bất thường.</div></td></tr>'
              }
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  // ===== VIEW 5: CSV / EXCEL UPLOAD =====
  function renderUploadView() {
    const res = state.uploadResult;
    return `
      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Nạp bảng kê đơn hàng (.csv / .xlsx) cho ${esc(state.workspace?.merchant?.merchant_name || state.merchantId)}</h2>
            <p>Dành cho hộ kinh doanh chưa kết nối API trực tiếp — hệ thống tự làm sạch mã đơn, tính phí dự kiến bằng số nguyên VND và ghi vết kiểm toán</p>
          </div>
        </div>
        <div class="card-body">
          <div class="upload-zone">
            <div style="font-weight:700;font-size:15px;margin-bottom:6px;">Chọn tệp CSV hoặc Excel bảng kê bán hàng</div>
            <div style="font-size:12.5px;color:#64748b;margin-bottom:16px;">Cột hỗ trợ: <span class="mono">ma_don, kenh, nha_cung_cap, ngay_don, so_tien, phi_ship</span></div>
            <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
              <input id="csv-file-input" type="file" accept=".csv,.xlsx,.xlsm" class="input" style="max-width:290px;">
              <button class="btn btn-primary" id="btn-upload-submit" type="button">Tải lên & Đối soát ngay</button>
              <button class="btn btn-soft-brand" id="btn-upload-sample" type="button">Nạp nhanh file mẫu (3 đơn)</button>
            </div>
          </div>

          ${
            res
              ? `
            <div style="margin-top:18px;">
              <div class="alert-box brand" style="margin-bottom:12px;">
                <div>
                  <strong>Đã nạp thành công tệp ${esc(res.filename)} (${res.ingested_count} đơn)</strong> ·
                  Tổng giá trị: <strong>${fmtVnd(res.total_value_vnd)}</strong> ·
                  Thực nhận ước tính sau phí: <strong>${fmtVnd(res.total_estimated_net_vnd)}</strong> (đã lưu Nhật ký kiểm toán).
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Mã đơn</th>
                      <th>Kênh</th>
                      <th>Đối tác</th>
                      <th>Thời gian</th>
                      <th class="right">Giá trị đơn</th>
                      <th class="right">Phí dự kiến</th>
                      <th class="right">Thực nhận dự kiến</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${res.rows
                      .map(
                        (r) => `
                      <tr>
                        <td class="mono" style="font-weight:700;">${esc(r.order_id)}</td>
                        <td>${esc(r.channel)}</td>
                        <td>${esc(r.provider_name)}</td>
                        <td class="num">${esc(r.order_timestamp)}</td>
                        <td class="right num">${fmtVnd(r.order_value_vnd)}</td>
                        <td class="right num">${fmtVnd(r.estimated_fee_vnd)} (${r.estimated_fee_bps} bps)</td>
                        <td class="right num" style="font-weight:700;color:#008744;">${fmtVnd(r.estimated_net_vnd)}</td>
                        <td><span class="badge badge-ok">${esc(r.status)}</span></td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>`
              : ""
          }
        </div>
      </section>
    `;
  }

  // ===== VIEW 6: BANK RM 40-MERCHANT PORTFOLIO =====
  function renderPortfolioView() {
    const p = state.portfolio;
    if (!p) return '<div class="empty-state">Đang tải danh mục 40 cửa hàng...</div>';

    let rows = p.merchants;
    if (state.portfolioFilter === "AML") rows = rows.filter((m) => m.aml_alert_count > 0);
    if (state.portfolioFilter === "UNLOCKED") rows = rows.filter((m) => !m.sme_lending_locked);
    if (state.portfolioFilter === "P0") rows = rows.filter((m) => m.p0_count > 0);
    if (state.portfolioQuery.trim()) {
      const ql = state.portfolioQuery.trim().toLowerCase();
      rows = rows.filter(
        (m) =>
          m.merchant_id.toLowerCase().includes(ql) ||
          m.merchant_name.toLowerCase().includes(ql) ||
          m.industry_name.toLowerCase().includes(ql) ||
          m.city.toLowerCase().includes(ql)
      );
    }

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon brand">${kpiIcon("bank")}</div>
            <span class="badge badge-ok">${p.total_merchants} cửa hàng</span>
          </div>
          <div>
            <div class="kpi-label">Tổng doanh thu danh mục</div>
            <div class="kpi-value num">${fmtShortVnd(p.total_gmv_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>${p.total_orders.toLocaleString("vi-VN")} đơn thật</span><span>01/09–02/12/2026</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon danger">${kpiIcon("alert")}</div>
            <span class="badge badge-p1">${p.total_exceptions} ngoại lệ</span>
          </div>
          <div>
            <div class="kpi-label">Tổng rò rỉ cần thu hồi</div>
            <div class="kpi-value num danger">${fmtVnd(p.total_open_exposure_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>Cơ hội tư vấn gom kênh VPBank</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon warn">${kpiIcon("shield")}</div>
            <span class="badge badge-p0">${p.total_aml_alerts} tín hiệu</span>
          </div>
          <div>
            <div class="kpi-label">Cảnh báo AML & Dòng tiền</div>
            <div class="kpi-value num">${p.total_aml_alerts} giao dịch</div>
          </div>
          <div class="kpi-sub"><span>Nạp vốn & chuyển khoản cá nhân</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon info">${kpiIcon("lock")}</div>
            <span class="badge ${p.unlocked_sme_count > 0 ? "badge-ok" : "badge-locked"}">${p.unlocked_sme_count}/${p.total_merchants} mở</span>
          </div>
          <div>
            <div class="kpi-label">Mở khóa Vay SME</div>
            <div class="kpi-value num">${p.unlocked_sme_count} / ${p.total_merchants}</div>
          </div>
          <div class="kpi-sub"><span>Chỉ mở khi Chủ shop đồng ý</span></div>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Cơ cấu doanh thu & rò rỉ theo 6 kênh (Toàn danh mục 40 cửa hàng)</h2>
            <p>So sánh tỷ trọng doanh thu và mức rò rỉ phát hiện trên từng kênh thanh toán</p>
          </div>
        </div>
        <div class="card-body">
          ${renderChannelAnalytics(p.channels_6, p.total_gmv_vnd, false)}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Danh mục 40 Cửa hàng & Gợi ý sản phẩm VPBank (${rows.length} cửa hàng)</h2>
            <p>Doanh thu xác thực vay SME luôn bị khóa mặc định cho tới khi Chủ cửa hàng cấp quyền ở Merchant Portal</p>
          </div>
          <div class="toolbar">
            <input class="input" id="portfolio-search-input" type="search" placeholder="Tìm cửa hàng, ngành, thành phố..." value="${esc(state.portfolioQuery)}" style="min-width:220px;">
            <div class="chip-bar" id="portfolio-filter-bar">
              <button class="chip ${state.portfolioFilter === "ALL" ? "active" : ""}" data-pf="ALL" type="button">Tất cả (40)</button>
              <button class="chip ${state.portfolioFilter === "P0" ? "active" : ""}" data-pf="P0" type="button">Có lỗi P0</button>
              <button class="chip ${state.portfolioFilter === "AML" ? "active" : ""}" data-pf="AML" type="button">Có cảnh báo AML</button>
              <button class="chip ${state.portfolioFilter === "UNLOCKED" ? "active" : ""}" data-pf="UNLOCKED" type="button">Đã mở SME</button>
            </div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Cửa hàng</th>
                <th>Ngành & Khu vực</th>
                <th class="right">Tỷ lệ khớp</th>
                <th class="right">Lệch cần xử lý</th>
                <th>Gợi ý VPBank Fit</th>
                <th>Doanh thu xét vay SME</th>
                <th class="right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (m) => `
                <tr>
                  <td>
                    <div style="font-weight:700;">${esc(m.merchant_name)}</div>
                    <div class="mono" style="font-size:11px;color:#64748b;">${esc(m.merchant_id)} · ${m.total_orders} đơn${m.aml_alert_count > 0 ? ' · <span style="color:#dc2626;font-weight:700;">AML</span>' : ""}</div>
                  </td>
                  <td>
                    <div>${esc(m.industry_name)}</div>
                    <div style="font-size:11.5px;color:#64748b;">${esc(m.city)} · ${esc(m.business_type_vi)}</div>
                  </td>
                  <td class="right num" style="font-weight:700;color:${Number(m.match_rate_pct) >= 88 ? "#008744" : "#d97706"};">${esc(m.match_rate_pct)}%</td>
                  <td class="right num" style="font-weight:700;color:${m.open_exposure_abs_vnd > 0 ? "#dc2626" : "#64748b"};">${fmtVnd(m.open_exposure_abs_vnd)}</td>
                  <td>
                    ${(m.vpbank_fit || [])
                      .slice(0, 2)
                      .map((f) => `<span class="badge badge-neutral" style="margin:2px 2px 2px 0;">${esc(f.product.replace("VPBank ", ""))}</span>`)
                      .join("")}
                  </td>
                  <td>
                    ${
                      m.sme_lending_locked
                        ? '<span class="badge badge-locked">Đã khóa · Chờ Consent</span>'
                        : `<span class="badge badge-ok">Đã mở: ${fmtVnd(m.verified_revenue_for_lending_vnd)}</span>`
                    }
                  </td>
                  <td class="right">
                    <button class="btn btn-sm btn-soft-brand" data-rm-inspect="${esc(m.merchant_id)}" type="button">Mở hồ sơ</button>
                  </td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  // ===== VIEW 7: CONSENT, RBAC SECURITY & AUDIT TRAIL =====
  function renderGovernanceView() {
    const ws = state.workspace;
    if (!ws) return '<div class="empty-state">Đang tải...</div>';
    const isOwner = state.role === "merchant_owner";
    const isMerchantRole = state.role === "merchant_accountant" || state.role === "merchant_owner";
    const otherMerchant = state.merchantId === "MCH-018" ? "MCH-011" : "MCH-018";

    const filteredEvents = state.auditOrderFilter.trim()
      ? state.auditEvents.filter((e) => (e.order_id || "").toLowerCase().includes(state.auditOrderFilter.trim().toLowerCase()))
      : state.auditEvents;

    return `
      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Quản lý Đồng ý chia sẻ dữ liệu (Consent — ${esc(ws.merchant.merchant_name)})</h2>
            <p>${
              isOwner
                ? "Bạn đang ở vai trò Chủ cửa hàng — có toàn quyền bật hoặc thu hồi chia sẻ doanh thu xác thực vay SME."
                : "Chế độ chỉ xem: chỉ Chủ cửa hàng mới có quyền bật/tắt Consent. Mọi thao tác từ vai trò khác đều bị API chặn HTTP 403."
            }</p>
          </div>
          ${
            !isOwner
              ? `<button class="btn btn-sm btn-soft-danger" id="btn-test-consent-403" type="button">Kiểm chứng chặn bật Consent (403)</button>`
              : ""
          }
        </div>
        <div class="card-body">
          <div class="grid-3">
            ${ws.consents
              .map((c) => {
                const meta = CONSENT_META[c.scope] || { title: c.scope, desc: "" };
                const granted = Boolean(c.granted);
                return `
                <div class="consent-card ${granted ? "granted" : "locked"}">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <strong>${esc(meta.title)}</strong>
                    <span class="badge ${granted ? "badge-ok" : "badge-locked"}">${granted ? "Đang bật" : "Đang khóa"}</span>
                  </div>
                  <p style="margin:0;font-size:12.5px;color:#475569;">${esc(meta.desc)}</p>
                  <div style="font-size:11.5px;color:#64748b;">Cập nhật bởi: <strong>${esc(c.granted_by)}</strong> · ${fmtDateTime(c.updated_at)}</div>
                  <div style="margin-top:auto;">
                    <button class="btn btn-sm ${granted ? "" : "btn-primary"}" data-consent-scope="${esc(c.scope)}" data-consent-next="${granted ? "0" : "1"}" ${isOwner ? "" : "disabled"} type="button">
                      ${isOwner ? (granted ? "Thu hồi quyền chia sẻ" : "Cấp quyền chia sẻ") : "Chỉ Chủ cửa hàng được chỉnh"}
                    </button>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </section>

      ${
        isMerchantRole
          ? `
        <div class="alert-box info">
          <div>
            <strong>Kiểm chứng cô lập dữ liệu từng cửa hàng (Tenant Isolation):</strong>
            Phiên hiện tại bị khóa cứng trong phạm vi <strong>${esc(state.merchantId)} (${esc(ws.merchant.merchant_name)})</strong>.
            Bấm nút bên cạnh để thử truy vấn chéo sang cửa hàng <strong>${esc(otherMerchant)}</strong> — máy chủ sẽ trả HTTP 403 và ghi thẳng vào Nhật ký kiểm toán.
          </div>
          <button class="btn btn-sm btn-soft-danger" id="btn-test-cross-tenant" data-target-mid="${esc(otherMerchant)}" type="button">Thử truy cập chéo ${esc(otherMerchant)} (403)</button>
        </div>`
          : ""
      }

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Nhật ký Kiểm toán Bất biến (${filteredEvents.length} sự kiện)</h2>
            <p>Khóa chỉ ghi thêm ở mức cơ sở dữ liệu (cấm UPDATE/DELETE) · Diễn giải rõ ràng thay cho JSON thô</p>
          </div>
          <div class="toolbar">
            <input class="input" id="audit-order-filter" type="search" placeholder="Lọc theo mã đơn (VD: ORD-00047)" value="${esc(state.auditOrderFilter)}" style="min-width:210px;">
            <button class="btn btn-sm btn-soft-brand" id="btn-export-evpack" type="button">Tải Gói Chứng Từ (JSON)</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Hành động</th>
                <th>Người thực hiện</th>
                <th>Mã đơn</th>
                <th>Tóm tắt nghiệp vụ & Chứng từ</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredEvents.length
                  ? filteredEvents
                      .map((ev) => {
                        const m = AUDIT_ACTION_VI[ev.action] || { label: ev.action, badge: "badge-neutral" };
                        return `
                      <tr>
                        <td class="num" style="white-space:nowrap;">${fmtDateTime(ev.created_at)}</td>
                        <td><span class="badge ${m.badge}">${esc(m.label)}</span></td>
                        <td style="font-weight:600;">${esc(ev.actor)}</td>
                        <td class="mono">${ev.order_id ? `<a href="#" data-open-order="${esc(ev.order_id)}" style="color:#008744;font-weight:700;text-decoration:none;">${esc(ev.order_id)}</a>` : "—"}</td>
                        <td style="font-size:12.5px;color:#334155;">${formatAuditSummary(ev)}</td>
                      </tr>`;
                      })
                      .join("")
                  : '<tr><td colspan="5"><div class="empty-state">Chưa có sự kiện kiểm toán nào. Hãy chạy AI điều tra hoặc thay đổi Consent để thấy nhật ký cập nhật tức thì.</div></td></tr>'
              }
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function formatAuditSummary(ev) {
    const p = ev.payload || {};
    if (ev.action === "ai_order_investigated") {
      return `Phân loại <strong>${esc(p.root_cause_name_vi || p.root_cause_code)}</strong> (${esc(p.priority)}) · Lệch ${fmtVnd(p.open_exposure_vnd)} · ${p.readonly_tools_used || 8} công cụ chỉ đọc, PII đã che ẩn.`;
    }
    if (ev.action === "cross_tenant_blocked") {
      return `Đã chặn yêu cầu đọc chéo từ cửa hàng <strong>${esc(p.scoped_merchant_id)}</strong> sang <strong>${esc(p.attempted_merchant_id)}</strong> (HTTP 403).`;
    }
    if (ev.action === "consent_modify_denied") {
      return `Chặn vai trò <strong>${esc(p.role)}</strong> sửa quyền <strong>${esc(p.scope)}</strong> (chỉ Chủ cửa hàng được phép).`;
    }
    if (ev.action === "file_ingested") {
      return `Đã nạp tệp <strong>${esc(p.filename)}</strong> gồm ${esc(p.ingested_count)} đơn hàng${p.total_value_vnd ? ` (tổng ${fmtVnd(p.total_value_vnd)})` : ""}.`;
    }
    if (p.proof_ref) {
      return `Đóng hồ sơ với mã chứng từ thực hiện <span class="mono">${esc(p.proof_ref)}</span>.`;
    }
    if (p.scope !== undefined) {
      const meta = CONSENT_META[p.scope]?.title || p.scope;
      return `Phạm vi <strong>${esc(meta)}</strong> → ${p.granted ? "Đã bật chia sẻ" : "Đã khóa"}.`;
    }
    if (p.note) return esc(p.note);
    const ids = (ev.source_record_ids || []).slice(0, 4).join(", ");
    return ids ? `Chứng từ liên quan: <span class="mono">${esc(ids)}</span>` : "Đã ghi nhận tuân thủ kiểm toán.";
  }

  // ===== ORDER & AI INVESTIGATION DRAWER =====
  async function openOrderDrawer(orderId) {
    state.drawerOrderId = orderId;
    state.drawerDetail = null;
    state.drawerInvestigation = null;
    const backdrop = document.getElementById("order-drawer-backdrop");
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    document.getElementById("drawer-order-title").textContent = `Đơn hàng ${orderId}`;
    document.getElementById("drawer-order-sub").textContent = "Đang tải 5 chặng dòng tiền và chứng từ đối chiếu...";
    document.getElementById("drawer-body").innerHTML = '<div class="empty-state">Đang truy xuất dữ liệu gốc...</div>';
    document.getElementById("drawer-foot").innerHTML = "";

    try {
      const detail = await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(orderId)}`);
      state.drawerDetail = detail;
      renderDrawer();
    } catch (err) {
      document.getElementById("drawer-body").innerHTML = `<div class="alert-box high"><div><strong>Lỗi tải chi tiết đơn:</strong> ${esc(err.message)}</div></div>`;
    }
  }

  function closeOrderDrawer() {
    const backdrop = document.getElementById("order-drawer-backdrop");
    backdrop.classList.remove("open");
    backdrop.setAttribute("aria-hidden", "true");
  }

  function renderDrawer() {
    const d = state.drawerDetail;
    if (!d) return;
    const s = d.summary;
    const b = s.breakdown;
    const inv = state.drawerInvestigation;
    const canPropose = state.role === "merchant_accountant" || state.role === "merchant_owner";

    document.getElementById("drawer-order-title").innerHTML =
      `${esc(s.order_id)} · ${esc(s.root_cause_name_vi)} ${priorityBadge(s.priority)}`;
    document.getElementById("drawer-order-sub").textContent =
      `${s.merchant_name} (${s.merchant_id}) · ${s.provider_code} · Khách hàng: ${s.buyer_masked.name} (${s.buyer_masked.phone} — PII đã che ẩn)`;

    const bodyEl = document.getElementById("drawer-body");
    bodyEl.innerHTML = `
      <!-- 5-Stage Money Flow Stepper -->
      <div>
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#64748b;margin-bottom:8px;">Dòng tiền 5 chặng (Đơn hàng → Sổ kế toán)</div>
        <div class="money-stepper">
          ${d.money_timeline
            .map(
              (st) => `
            <div class="step-node ${esc(st.status)}">
              <div class="step-num">Bước ${st.step}</div>
              <div class="step-title">${esc(st.title)}</div>
              <div class="step-amt num">${fmtVnd(st.amount_vnd)}</div>
              <div class="step-detail">${esc(st.detail)}</div>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <!-- Contract Math Transparency -->
      <div>
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#64748b;margin-bottom:8px;">
          Phép tính hợp đồng minh bạch (100% số nguyên VND · ${s.contract_id ? `HĐ ${esc(s.contract_id)}` : "Không qua cổng"})
        </div>
        <div class="math-grid">
          <div class="math-cell"><span>Khách phải trả</span><strong class="num">${fmtVnd(b.customer_payable_vnd)}</strong></div>
          <div class="math-cell"><span>Trợ giá sàn</span><strong class="num">${fmtVnd(b.discount_platform_vnd)}</strong></div>
          <div class="math-cell"><span>Phí xử lý</span><strong class="num">-${fmtVnd(b.processing_fee_vnd)}</strong></div>
          <div class="math-cell"><span>Hoa hồng & Khấu trừ</span><strong class="num">-${fmtVnd(b.commission_vnd + b.withholding_vnd)}</strong></div>
          <div class="math-cell"><span>Đúng hợp đồng</span><strong class="num" style="color:#008744;">${fmtVnd(s.contractual_net_vnd)}</strong></div>
          <div class="math-cell"><span>Thực nhận</span><strong class="num">${fmtVnd(s.actual_received_vnd)}</strong></div>
          <div class="math-cell"><span>Chênh lệch mở</span><strong>${exposureSpan(s.open_exposure_vnd)}</strong></div>
          <div class="math-cell"><span>Hạn trả (+1 ngày ân hạn)</span><strong class="num">${esc(s.expected_payout_date || "Tiền mặt")}${s.grace_limit_date ? ` (${esc(s.grace_limit_date)})` : ""}</strong></div>
        </div>
      </div>

      <!-- Fuzzy Transfer Candidates if TRANSFER_UNMATCHED -->
      ${
        s.transfer_candidates && s.transfer_candidates.length
          ? `
        <div class="alert-box info" style="flex-direction:column;gap:8px;">
          <strong>Gợi ý khớp mờ báo có chuyển khoản thiếu mã đơn (${s.transfer_candidates.length} ứng viên):</strong>
          ${s.transfer_candidates
            .map(
              (tc) => `
            <div style="width:100%;background:#fff;border:1px solid #bae6fd;border-radius:8px;padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <div>
                <span class="mono" style="font-weight:700;">${esc(tc.statement_line_id)}</span> · Ngày ${esc(tc.booking_date)} · <strong>${fmtVnd(tc.amount_vnd)}</strong> · Người chuyển: ${esc(tc.counterparty_masked)}
                <div style="font-size:11.5px;color:#475569;">${esc(tc.match_reasons.join(" · "))}</div>
              </div>
              <span class="badge badge-ok">Độ khớp ${tc.confidence_pct}%</span>
            </div>`
            )
            .join("")}
        </div>`
          : ""
      }

      <!-- AI Agent Investigation Panel -->
      <div class="ai-panel">
        <div class="ai-panel-head">
          <div>
            <strong style="font-size:14px;color:#064e3b;">Trợ lý AI Điều tra Chứng từ (8 công cụ chỉ đọc)</strong>
            <div style="font-size:12px;color:#047857;">AI không tự cộng trừ tiền, không tự chi tiền/sửa sổ · Bắt buộc dẫn mã chứng từ gốc</div>
          </div>
          <button class="btn btn-primary btn-sm" id="btn-run-ai-inv" type="button">
            ${inv ? "Chạy lại AI Điều tra" : "Chạy AI Điều tra ngay"}
          </button>
        </div>

        ${
          inv
            ? `
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-ok">PII Đã Che Ẩn (NĐ 13/2023)</span>
            <span class="badge badge-p3">${inv.readonly_tools_used} công cụ chỉ đọc</span>
            <span class="badge ${inv.requires_two_approvers ? "badge-p0" : "badge-neutral"}">${inv.requires_two_approvers ? "Bắt buộc duyệt 2 cấp Maker-Checker" : "Duyệt 1 cấp"}</span>
          </div>
          <div class="ai-explanation">${esc(inv.explanation_vi)}</div>
          <div style="font-size:12.5px;color:#065f46;"><strong>Đề xuất hành động:</strong> ${esc(inv.recommended_action_vi)}</div>
          <div>
            <div style="font-size:11.5px;font-weight:700;color:#475569;margin-bottom:5px;">Mã chứng từ đã đối chiếu thật (${inv.cited_evidence_ids.length}):</div>
            <div class="evidence-chips">
              ${inv.cited_evidence_ids.map((id) => `<span class="ev-chip">${esc(id)}</span>`).join("")}
            </div>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:700;color:#475569;margin-bottom:5px;">Nhật ký thực thi 8 công cụ chỉ đọc (Tool Trace):</div>
            <div class="tool-trace-list">
              ${inv.tool_trace
                .map(
                  (t) => `
                <div class="tool-trace-item">
                  <div class="tool-name"><span>${esc(t.tool)}</span><span style="color:#64748b;font-weight:500;">${esc(t.mode)}</span></div>
                  <div style="color:#334155;">${esc(t.summary)}</div>
                </div>`
                )
                .join("")}
            </div>
          </div>`
            : `<div style="font-size:13px;color:#475569;">Bấm <strong>"Chạy AI Điều tra ngay"</strong> để trợ lý thực thi 8 công cụ tra cứu chỉ đọc, che ẩn PII người mua, trích dẫn mã chứng từ gốc và tạo lập luận nghiệp vụ.</div>`
        }
      </div>

      <!-- Linked Source Records Summary -->
      <div>
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#64748b;margin-bottom:6px;">Chứng từ gốc liên kết (${s.evidence_ids.length} mã)</div>
        <div class="evidence-chips">
          ${s.evidence_ids.length ? s.evidence_ids.map((id) => `<span class="ev-chip">${esc(id)}</span>`).join("") : '<span style="color:#64748b;font-size:12.5px;">Chưa có chứng từ đối chiếu</span>'}
        </div>
      </div>
    `;

    const footEl = document.getElementById("drawer-foot");
    const hasOpenApp = (d.existing_approvals || []).some((a) => a.status !== "REJECTED" && a.status !== "CLOSED");
    footEl.innerHTML = `
      <button class="btn btn-sm" id="btn-drawer-download-ev" type="button">Tải Gói Chứng Từ (JSON)</button>
      <div style="display:flex;align-items:center;gap:8px;">
        ${
          s.is_exception && canPropose
            ? `<button class="btn btn-primary btn-sm" id="btn-drawer-create-proposal" type="button">${hasOpenApp ? "Mở hồ sơ trong Hàng đợi duyệt →" : "Tạo đề xuất & Đẩy hàng đợi duyệt"}</button>`
            : !canPropose && s.is_exception
            ? `<span style="font-size:12px;color:#64748b;">Vai trò ${esc(currentRoleObj().label_vi)} chỉ xem — không tạo đề xuất chi tiền hộ cửa hàng.</span>`
            : '<span class="badge badge-ok">Đơn sạch · Không cần mở hồ sơ xử lý</span>'
        }
      </div>
    `;

    // Wire drawer buttons
    document.getElementById("btn-run-ai-inv")?.addEventListener("click", async () => {
      const btn = document.getElementById("btn-run-ai-inv");
      btn.disabled = true;
      btn.textContent = "Đang gọi 8 công cụ chỉ đọc...";
      try {
        const res = await apiFetch(
          `/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(s.order_id)}/investigate`,
          { method: "POST", body: { create_proposal: false } }
        );
        state.drawerInvestigation = res.investigation;
        await loadCurrentData();
        renderChrome();
        renderDrawer();
        showToast(`AI đã hoàn tất điều tra đơn ${s.order_id} với ${res.investigation.cited_evidence_ids.length} mã chứng từ.`);
      } catch (err) {
        showToast(err.message, "error");
        renderDrawer();
      }
    });

    document.getElementById("btn-drawer-create-proposal")?.addEventListener("click", async () => {
      if (hasOpenApp) {
        closeOrderDrawer();
        switchView("approvals");
        return;
      }
      try {
        const res = await apiFetch(
          `/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(s.order_id)}/investigate`,
          { method: "POST", body: { create_proposal: true } }
        );
        state.drawerInvestigation = res.investigation;
        await loadCurrentData();
        renderChrome();
        closeOrderDrawer();
        switchView("approvals");
        showToast(`Đã tạo đề xuất ${res.approval.approval_id} cho đơn ${s.order_id} và đưa vào hàng đợi duyệt.`);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    document.getElementById("btn-drawer-download-ev")?.addEventListener("click", () => {
      downloadEvidencePack(s.order_id);
    });
  }

  async function downloadEvidencePack(orderId) {
    try {
      const pack = await apiFetch(
        `/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(orderId)}/evidence-pack`
      );
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `RevGuard_EvidencePack_${state.merchantId}_${orderId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Đã xuất gói chứng từ JSON cho đơn ${orderId}.`);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // ===== RENDER & EVENT BINDING =====
  function renderView() {
    const root = document.getElementById("app-content");
    if (state.activeView === "command") root.innerHTML = renderCommandView();
    else if (state.activeView === "exceptions") root.innerHTML = renderExceptionsView();
    else if (state.activeView === "approvals") root.innerHTML = renderApprovalsView();
    else if (state.activeView === "aml") root.innerHTML = renderAmlView();
    else if (state.activeView === "upload") root.innerHTML = renderUploadView();
    else if (state.activeView === "portfolio") root.innerHTML = renderPortfolioView();
    else if (state.activeView === "governance") root.innerHTML = renderGovernanceView();
    bindViewEvents(root);
  }

  function bindViewEvents(root) {
    // Channel bar click -> filter exceptions by channel
    root.querySelectorAll("[data-filter-channel]").forEach((el) => {
      el.addEventListener("click", () => {
        state.orderChannel = el.dataset.filterChannel;
        state.orderOnlyExc = false;
        state.orderPriority = "ALL";
        switchView("exceptions");
      });
    });

    // Open order drawer clicks
    root.querySelectorAll("[data-open-order]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openOrderDrawer(el.dataset.openOrder);
      });
    });

    // Shortcuts to exceptions view
    root.querySelector("#ribbon-view-all-btn")?.addEventListener("click", () => {
      state.orderOnlyExc = false;
      state.orderPriority = "ALL";
      switchView("exceptions");
    });
    root.querySelector("#goto-exceptions-btn")?.addEventListener("click", () => {
      state.orderOnlyExc = true;
      state.orderPriority = "ALL";
      switchView("exceptions");
    });

    // Exceptions filters
    root.querySelector("#order-search-input")?.addEventListener("input", (e) => {
      state.orderQuery = e.target.value;
      renderView();
      const inp = document.getElementById("order-search-input");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    root.querySelector("#order-rc-select")?.addEventListener("change", (e) => {
      state.orderRootCause = e.target.value;
      renderView();
    });
    root.querySelector("#order-ch-select")?.addEventListener("change", (e) => {
      state.orderChannel = e.target.value;
      renderView();
    });
    root.querySelectorAll("#priority-chip-bar .chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.orderOnlyExc = btn.dataset.exc === "1";
        state.orderPriority = btn.dataset.prio;
        renderView();
      });
    });

    // Approval decisions
    root.querySelectorAll("[data-decide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const aid = btn.dataset.aid;
        const decision = btn.dataset.decide;
        const note = document.getElementById(`note-${aid}`)?.value || "";
        try {
          const res = await apiFetch(
            `/v2/merchants/${encodeURIComponent(state.merchantId)}/approvals/${encodeURIComponent(aid)}/decide`,
            { method: "POST", body: { decision, note } }
          );
          await loadCurrentData();
          renderChrome();
          renderView();
          const stLabel = APPROVAL_STATUS_VI[res.approval.status]?.label || res.approval.status;
          showToast(`Cập nhật hồ sơ ${aid}: ${stLabel}.`);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    root.querySelectorAll("[data-close-aid]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const aid = btn.dataset.closeAid;
        const proof_ref = document.getElementById(`proof-${aid}`)?.value?.trim() || "";
        try {
          await apiFetch(
            `/v2/merchants/${encodeURIComponent(state.merchantId)}/approvals/${encodeURIComponent(aid)}/close`,
            { method: "POST", body: { proof_ref } }
          );
          await loadCurrentData();
          renderChrome();
          renderView();
          showToast(`Đã đóng hồ sơ ${aid} kèm mã chứng từ ${proof_ref}.`);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    // Upload CSV / Sample
    root.querySelector("#btn-upload-submit")?.addEventListener("click", async () => {
      const inp = document.getElementById("csv-file-input");
      if (!inp?.files?.length) {
        showToast("Vui lòng chọn file .csv hoặc .xlsx trước khi tải lên.", "warn");
        return;
      }
      const fd = new FormData();
      fd.append("file", inp.files[0]);
      try {
        const res = await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/upload`, {
          method: "POST",
          body: fd,
        });
        state.uploadResult = res;
        await loadCurrentData();
        renderChrome();
        renderView();
        showToast(`Đã nạp ${res.ingested_count} đơn từ ${res.filename}.`);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    root.querySelector("#btn-upload-sample")?.addEventListener("click", async () => {
      const sampleCsv = [
        "ma_don,kenh,nha_cung_cap,ngay_don,so_tien,phi_ship",
        "ORD-UPL-9001,ewallet,MoMo,2026-12-01 10:15:00,450000,20000",
        "ORD-UPL-9002,cod,GHTK,2026-12-01 14:30:00,1280000,35000",
        "ORD-UPL-9003,vietqr,VPBank,2026-12-01 16:45:00,620000,0",
      ].join("\n");
      const fd = new FormData();
      fd.append("file", new Blob([sampleCsv], { type: "text/csv" }), "bang_ke_mau_revguard.csv");
      try {
        const res = await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/upload`, {
          method: "POST",
          body: fd,
        });
        state.uploadResult = res;
        await loadCurrentData();
        renderChrome();
        renderView();
        showToast(`Đã nạp nhanh 3 đơn mẫu vào cửa hàng ${state.merchantId}.`);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Portfolio search, filter & inspect
    root.querySelector("#portfolio-search-input")?.addEventListener("input", (e) => {
      state.portfolioQuery = e.target.value;
      renderView();
      const inp = document.getElementById("portfolio-search-input");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    root.querySelectorAll("#portfolio-filter-bar .chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.portfolioFilter = btn.dataset.pf;
        renderView();
      });
    });
    root.querySelectorAll("[data-rm-inspect]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.merchantId = btn.dataset.rmInspect;
        renderMerchantSelect();
        await loadCurrentData();
        switchView("command");
      });
    });

    // Governance: Consent toggle, 403 tests & Audit filter
    root.querySelectorAll("[data-consent-scope]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const scope = btn.dataset.consentScope;
        const granted = btn.dataset.consentNext === "1";
        try {
          await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/consent`, {
            method: "POST",
            body: { scope, granted },
          });
          await loadCurrentData();
          renderChrome();
          renderView();
          showToast(`Đã ${granted ? "bật" : "thu hồi"} quyền chia sẻ thành công (đã lưu Nhật ký kiểm toán).`);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    root.querySelector("#btn-test-consent-403")?.addEventListener("click", async () => {
      try {
        await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/consent`, {
          method: "POST",
          body: { scope: "SME_LENDING_VERIFIED_REVENUE", granted: true },
        });
      } catch (err) {
        await loadCurrentData();
        renderView();
        showToast(`Kiểm chứng thành công: ${err.message}`, "warn");
      }
    });

    root.querySelector("#btn-test-cross-tenant")?.addEventListener("click", async (e) => {
      const target = e.currentTarget.dataset.targetMid;
      try {
        await apiFetch(`/v2/merchants/${encodeURIComponent(target)}/workspace`);
      } catch (err) {
        await loadCurrentData();
        renderView();
        showToast(`Kiểm chứng bảo mật thành công: ${err.message}`, "warn");
      }
    });

    root.querySelector("#audit-order-filter")?.addEventListener("input", (e) => {
      state.auditOrderFilter = e.target.value;
      renderView();
      const inp = document.getElementById("audit-order-filter");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    root.querySelector("#btn-export-evpack")?.addEventListener("click", () => {
      const targetOrder =
        state.auditOrderFilter.trim() ||
        state.workspace?.orders?.find((o) => o.is_exception)?.order_id ||
        "ORD-00047";
      downloadEvidencePack(targetOrder);
    });
  }

  // ===== BOOTSTRAP =====
  async function init() {
    // Theme toggle (Executive Light default / optional Obsidian Dark)
    const savedTheme = localStorage.getItem("revguard_theme") || "light";
    if (savedTheme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      if (isDark) {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("revguard_theme", "light");
      } else {
        document.documentElement.setAttribute("data-theme", "dark");
        localStorage.setItem("revguard_theme", "dark");
      }
    });

    document.getElementById("open-role-modal-btn").addEventListener("click", openRoleModal);
    document.getElementById("close-role-modal-btn").addEventListener("click", closeRoleModal);
    document.getElementById("role-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "role-modal-backdrop") closeRoleModal();
    });
    document.getElementById("close-drawer-btn").addEventListener("click", closeOrderDrawer);
    document.getElementById("order-drawer-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "order-drawer-backdrop") closeOrderDrawer();
    });

    document.getElementById("merchant-select").addEventListener("change", async (e) => {
      state.merchantId = e.target.value;
      state.orderRootCause = "ALL";
      state.orderChannel = "ALL";
      state.uploadResult = null;
      try {
        await loadCurrentData();
        renderChrome();
        renderView();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Respect hash redirects from legacy links
    const hash = (location.hash || "").replace("#", "");
    if (["command", "exceptions", "approvals", "aml", "upload", "portfolio", "governance"].includes(hash)) {
      state.activeView = hash;
    }

    try {
      const [ov, roleData] = await Promise.all([
        fetch("/v2/system/overview").then((r) => r.json()),
        fetch("/v2/roles").then((r) => r.json()),
      ]);
      state.overview = ov;
      state.roles = roleData.roles || [];
      state.merchants = roleData.merchants || [];
      renderMerchantSelect();
      await loadCurrentData();
      renderChrome();
      renderView();
    } catch (err) {
      document.getElementById("app-content").innerHTML = `
        <div class="alert-box high">
          <div>
            <strong>Không thể kết nối máy chủ RevGuard.</strong> Hãy đảm bảo đã khởi chạy <span class="mono">uvicorn api.main:app --reload</span>. (${esc(err.message)})
          </div>
        </div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();

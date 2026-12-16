/* RevGuard Unified Fintech Web App — Human-First Simplified UX (2,400-order / 22-root-cause platform) */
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

  const PRIORITY_PLAIN_VI = {
    P0: { label: "Khẩn cấp", cls: "badge-p0", tip: "Liên quan trực tiếp tiền của khách mua (thu trùng, chưa hoàn tiền)" },
    P1: { label: "Ưu tiên cao", cls: "badge-p1", tip: "Tiền hàng quá hạn chưa về hoặc chênh lệch tiền thực nhận" },
    P2: { label: "Cảnh báo", cls: "badge-p2", tip: "Đối tác trừ sai phí, phạt nhầm hoặc chuyển khoản thiếu mã đơn" },
    P3: { label: "Nhắc sổ sách", cls: "badge-p3", tip: "Tiền đã về đủ, chỉ còn sổ sách nội bộ chưa ghi nhận phí/hoa hồng" },
    P4: { label: "Đơn ổn định", cls: "badge-p4", tip: "Đã khớp đủ hoặc đang chờ tiền về đúng lịch hẹn" },
  };

  const AUDIT_ACTION_VI = {
    ai_order_investigated: { label: "AI kiểm tra đơn hàng", badge: "badge-p3" },
    order_investigated: { label: "AI kiểm tra đơn hàng", badge: "badge-p3" },
    approval_created: { label: "Tạo yêu cầu duyệt mới", badge: "badge-p2" },
    approval_first_approved: { label: "Đã duyệt bước 1", badge: "badge-p3" },
    approval_second_approved: { label: "Đã duyệt bước 2", badge: "badge-ok" },
    approval_l1_approved: { label: "Đã duyệt bước 1", badge: "badge-p3" },
    approval_l2_approved: { label: "Đã duyệt bước 2", badge: "badge-ok" },
    approval_approved: { label: "Đã duyệt đề xuất", badge: "badge-ok" },
    approval_rejected: { label: "Từ chối xử lý", badge: "badge-p0" },
    approval_closed: { label: "Hoàn tất & lưu chứng từ", badge: "badge-ok" },
    consent_updated: { label: "Đổi quyền chia sẻ dữ liệu", badge: "badge-purple" },
    consent_granted: { label: "Chủ shop bật chia sẻ", badge: "badge-ok" },
    consent_revoked: { label: "Chủ shop tắt chia sẻ", badge: "badge-p1" },
    consent_modify_denied: { label: "Chặn đổi quyền trái phép", badge: "badge-p0" },
    cross_tenant_blocked: { label: "Chặn xem trộm cửa hàng khác", badge: "badge-p0" },
    file_ingested: { label: "Tải lên file bảng kê", badge: "badge-neutral" },
  };

  const APPROVAL_STATUS_VI = {
    PENDING: { label: "Chờ duyệt bước 1", cls: "badge-p2" },
    AWAITING_SECOND_APPROVER: { label: "Chờ người thứ 2 duyệt", cls: "badge-p1" },
    APPROVED: { label: "Đã duyệt · Chờ nhập mã chứng từ", cls: "badge-p3" },
    CLOSED: { label: "Đã xử lý xong", cls: "badge-ok" },
    REJECTED: { label: "Đã từ chối", cls: "badge-p0" },
  };

  const CONSENT_META = {
    RECONCILIATION: {
      title: "Tự động đối soát tiền hàng",
      desc: "Cho phép hệ thống khớp đơn bán hàng với sao kê ngân hàng để tìm khoản bị hụt hoặc trễ hạn.",
    },
    VPBANK_PRODUCT_FIT: {
      title: "Nhận gợi ý gói thu hộ VPBank",
      desc: "Gợi ý giải pháp QR, máy quẹt thẻ hoặc tài khoản kinh doanh phù hợp để giảm phí và bớt lỗi thu tiền.",
    },
    SME_LENDING_VERIFIED_REVENUE: {
      title: "Chia sẻ doanh thu thật để xét vay vốn",
      desc: "Mặc định luôn khóa. Chỉ khi Chủ cửa hàng bật nút này, chuyên viên VPBank mới xem được doanh thu đã đối soát để hỗ trợ vay vốn.",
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
    if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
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
      const err = new Error(data.detail || `Lỗi kết nối (${resp.status})`);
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
        { section: "Ngân hàng VPBank" },
        { id: "portfolio", label: "40 Cửa hàng", badge: "40" },
        { id: "aml", label: "Cảnh báo dòng tiền", badge: amlBadge, danger: true },
        { section: "Cửa hàng đang chọn" },
        { id: "command", label: "Tổng quan cửa hàng", badge: null },
        { id: "exceptions", label: "Đơn lệch tiền", badge: excBadge },
        { id: "governance", label: "Quyền chia sẻ & Lịch sử", badge: null },
      ];
    }
    if (role === "ops_auditor") {
      return [
        { section: "Kiểm tra & Giám sát" },
        { id: "governance", label: "Lịch sử thao tác", badge: null },
        { id: "approvals", label: "Hồ sơ chờ duyệt", badge: pendBadge },
        { id: "portfolio", label: "40 Cửa hàng", badge: "40" },
        { id: "aml", label: "Cảnh báo dòng tiền", badge: amlBadge, danger: true },
        { section: "Tra cứu chi tiết" },
        { id: "exceptions", label: "Danh sách đơn hàng", badge: excBadge },
      ];
    }
    // Merchant Accountant & Merchant Owner
    return [
      { section: "Theo dõi tiền hàng" },
      { id: "command", label: "Tổng quan", badge: null },
      { id: "exceptions", label: "Đơn lệch cần đòi", badge: excBadge, danger: excBadge > 0 },
      { id: "approvals", label: "Chờ duyệt xử lý", badge: pendBadge, danger: pendBadge > 0 },
      { section: "Tiện ích cửa hàng" },
      { id: "aml", label: "Tiền ngoài bán hàng", badge: amlBadge, danger: amlBadge > 0 },
      { id: "upload", label: "Tải lên bảng kê", badge: null },
      { id: "governance", label: "Mở khóa vay & Lịch sử", badge: null },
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

    const kickerMap = {
      merchant: "CỬA HÀNG ĐANG XEM",
      bank_rm: "NGÂN HÀNG VPBANK",
      audit: "KIỂM TOÁN NỘI BỘ",
    };
    document.getElementById("portal-kicker").textContent = kickerMap[roleObj.portal] || "CỬA HÀNG";
    document.getElementById("portal-name").textContent =
      roleObj.portal === "bank_rm"
        ? "Quản lý 40 Cửa hàng"
        : (curMerchant ? curMerchant.merchant_name : state.merchantId);
    document.getElementById("portal-sub").textContent =
      roleObj.portal === "bank_rm"
        ? `Đang mở: ${curMerchant ? curMerchant.merchant_name : state.merchantId}`
        : roleObj.label_vi;

    // Role button in topbar
    document.getElementById("role-avatar").textContent = ROLE_AVATARS[state.role] || "RG";
    document.getElementById("role-label").textContent = roleObj.label_vi;
    document.getElementById("role-actor").textContent = `${roleObj.actor_name.split("(")[0].trim()} · Đổi ▾`;

    if (state.overview) {
      const ov = state.overview;
      document.getElementById("sidebar-engine-stat").textContent =
        `Đã đối soát ${ov.total_orders.toLocaleString("vi-VN")} đơn (${ov.compute_ms} ms) · Khớp ${ov.practice_matched}/${ov.practice_total} mẫu chuẩn · ${ov.cod_delivered_checked}/145 đơn COD · Đủ ${ov.active_root_causes}/${ov.total_root_causes} nhóm nguyên nhân (100% số nguyên VND).`;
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

    const shopLabel = curMerchant ? curMerchant.merchant_name : state.merchantId;
    const titles = {
      command: ["Tổng quan tiền hàng", `${shopLabel} · Kỳ 01/09/2026 – 02/12/2026`],
      exceptions: ["Đơn hàng cần kiểm tra", `${shopLabel} · Bấm vào đơn bất kỳ để xem nguyên nhân và cách đòi tiền`],
      approvals: ["Hồ sơ chờ duyệt xử lý", "Khoản lệch lớn hoặc hoàn tiền khách cần 2 người duyệt độc lập"],
      aml: ["Khoản tiền ngoài bán hàng", "Tiền chủ shop tự nạp vốn hoặc chuyển khoản cá nhân được tách riêng khỏi doanh thu"],
      upload: ["Tải lên bảng kê bán hàng", "Dành cho cửa hàng xuất file Excel / CSV từ phần mềm bán hàng"],
      portfolio: ["Danh mục 40 Cửa hàng", "Theo dõi dòng tiền, gợi ý giải pháp thu hộ VPBank và hỗ trợ vay vốn"],
      governance: ["Mở khóa vay vốn & Lịch sử", `${shopLabel} · Chủ cửa hàng toàn quyền bật hoặc tắt chia sẻ doanh thu`],
    };
    const [h1, sub] = titles[state.activeView] || titles.command;
    document.getElementById("topbar-title").textContent = h1;
    document.getElementById("topbar-subtitle").textContent = sub;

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
          `<option value="${esc(m.merchant_id)}" ${m.merchant_id === state.merchantId ? "selected" : ""}>${esc(m.merchant_name)} (${m.exception_orders} đơn lệch)</option>`
      )
      .join("");
  }

  function renderRoleModal() {
    const friendlyDesc = {
      merchant_accountant: "Xem tiền về, tìm đơn bị hụt tiền, tạo đề xuất xử lý và duyệt bước 1.",
      merchant_owner: "Xem toàn bộ tiền cửa hàng, duyệt chốt bước 2 và quyết định bật/tắt chia sẻ doanh thu để vay vốn.",
      bank_rm: "Xem tổng quan 40 cửa hàng để tư vấn gói thu hộ VPBank (chỉ xem được doanh thu vay vốn khi Chủ shop đồng ý).",
      ops_auditor: "Kiểm tra lịch sử mọi thao tác và đảm bảo không ai tự ý sửa xóa số liệu.",
    };
    const box = document.getElementById("role-cards");
    box.innerHTML = state.roles
      .map(
        (r) => `
      <button class="role-card ${r.role === state.role ? "selected" : ""}" data-role="${esc(r.role)}" type="button">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong>${esc(r.label_vi)}</strong>
          ${r.role === state.role ? '<span class="badge badge-ok">Đang chọn</span>' : ""}
        </div>
        <div class="role-actor">${esc(r.actor_name)}</div>
        <p>${esc(friendlyDesc[r.role] || r.scope_desc)}</p>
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
      showToast(`Đã chuyển sang góc nhìn: ${currentRoleObj().label_vi}`);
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
    const r = 56;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const slices = channels
      .filter((c) => Number(c.gmv_vnd || 0) > 0)
      .map((c) => {
        const val = Number(c.gmv_vnd || 0);
        const len = (val / sumGmv) * circ;
        const color = CHANNEL_COLORS[c.key] || "#008744";
        const seg = `<circle cx="74" cy="74" r="${r}" fill="none" stroke="${color}" stroke-width="15" stroke-dasharray="${Math.max(2, len - 2).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt"/>`;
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
        const attr = clickable && gmv > 0 ? `data-filter-channel="${esc(c.key)}" title="Bấm để xem các đơn kênh ${esc(c.label)}"` : "";
        return `
        <div class="ch-row" ${attr}>
          <div class="ch-row-top">
            <span class="ch-name"><span class="ch-swatch" style="background:${color};"></span>${esc(c.label)} <span style="color:var(--text-muted);font-weight:400;">(${c.orders})</span></span>
            <div class="ch-metrics num">
              <strong style="color:var(--text);">${fmtVnd(gmv)}</strong>
              ${
                leak > 0
                  ? `<span class="badge badge-p0" style="padding:1px 7px;font-size:10.5px;">Lệch ${fmtShortVnd(leak)}</span>`
                  : `<span style="color:var(--brand);font-weight:600;font-size:11.5px;">Khớp đủ</span>`
              }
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
          <svg viewBox="0 0 148 148" aria-label="Tỷ trọng tiền bán hàng theo 6 kênh">
            <circle cx="74" cy="74" r="${r}" fill="none" stroke="var(--surface-hover)" stroke-width="15"/>
            ${slices}
          </svg>
          <div class="donut-center">
            <span>Tổng bán</span>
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
    const meta = PRIORITY_PLAIN_VI[p] || { label: p, cls: "badge-neutral", tip: p };
    return `<span class="badge ${meta.cls}" title="${esc(meta.tip)}">${esc(meta.label)}</span>`;
  }

  function exposureSpan(amt) {
    const n = Number(amt || 0);
    if (n > 0) return `<span class="num money-pos">Thiếu ${fmtVnd(n)}</span>`;
    if (n < 0) return `<span class="num money-neg">Thu dư ${fmtVnd(Math.abs(n))}</span>`;
    return `<span class="num money-zero">Khớp đủ</span>`;
  }

  // ===== VIEW 1: CLEAN OVERVIEW (HUMAN-FIRST) =====
  function renderCommandView() {
    const ws = state.workspace;
    if (!ws) return '<div class="empty-state">Đang tải số liệu cửa hàng...</div>';
    const k = ws.kpis;
    const topExceptions = ws.orders.filter((o) => o.is_exception).slice(0, 6);

    const quickExamples =
      state.merchantId === "MCH-018"
        ? `
          <div class="spotlight-row">
            <button class="spotlight-card" data-open-order="ORD-00047" type="button">
              <div class="spotlight-meta">
                <strong>Đơn J&T thu hộ đã giao nhưng quá hạn chưa trả tiền</strong>
                <span>Mã đơn ORD-00047 · Bấm để xem chi tiết & đòi tiền</span>
              </div>
              <span class="badge badge-p0 num">Thiếu 418.460đ →</span>
            </button>
            <button class="spotlight-card" data-open-order="ORD-02186" type="button">
              <div class="spotlight-meta">
                <strong>Đơn GHTK cuối tuần đang chờ tiền về đúng lịch</strong>
                <span>Mã đơn ORD-02186 · Hệ thống tự hiểu còn trong hạn, không báo lỗi nhầm</span>
              </div>
              <span class="badge badge-ok">Đang về đúng hạn →</span>
            </button>
          </div>`
        : state.merchantId === "MCH-011"
        ? `
          <div class="spotlight-row">
            <button class="spotlight-card" data-open-order="ORD-00373" type="button">
              <div class="spotlight-meta">
                <strong>Khách bị trừ tiền 2 lần qua cổng VNPAY</strong>
                <span>Mã đơn ORD-00373 · Cần hoàn lại tiền dư cho khách (2 người duyệt)</span>
              </div>
              <span class="badge badge-p0 num">Thu dư 922.807đ →</span>
            </button>
          </div>`
        : "";

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon brand">${kpiIcon("wallet")}</div>
            <span class="badge badge-ok">${k.total_orders} đơn bán</span>
          </div>
          <div>
            <div class="kpi-label">Tiền phải thu về</div>
            <div class="kpi-value num">${fmtVnd(k.expected_net_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>Đã trừ phí đối tác</span><span>${esc(ws.merchant.industry_name)}</span></div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon info">${kpiIcon("bank")}</div>
            <span class="badge badge-p3">${esc(ws.merchant.bank_name)}</span>
          </div>
          <div>
            <div class="kpi-label">Đã vào tài khoản</div>
            <div class="kpi-value num">${fmtVnd(k.actual_received_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>Số TK ${esc(ws.merchant.account_masked)}</span></div>
        </div>

        <div class="kpi-card clickable" id="kpi-jump-exceptions" title="Bấm để xem danh sách các đơn đang bị lệch tiền">
          <div class="kpi-top">
            <div class="kpi-icon danger">${kpiIcon("alert")}</div>
            <span class="badge badge-p0">${k.exception_orders} đơn cần xem</span>
          </div>
          <div>
            <div class="kpi-label">Đang thiếu / lệch</div>
            <div class="kpi-value num danger">${fmtVnd(k.open_exposure_abs_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>${k.pending_approvals} yêu cầu chờ duyệt</span><span style="color:var(--brand);font-weight:600;">Xem ngay →</span></div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon warn">${kpiIcon("check")}</div>
            <span class="badge ${ws.sme_lending.locked ? "badge-neutral" : "badge-ok"}">${ws.sme_lending.locked ? "Vay vốn: Đang tắt" : "Vay vốn: Đang bật"}</span>
          </div>
          <div>
            <div class="kpi-label">Đơn về đúng hẹn</div>
            <div class="kpi-value num brand">${esc(k.match_rate_pct)}%</div>
          </div>
          <div class="kpi-sub"><span>${k.matched_orders} / ${k.total_orders} đơn ổn định</span></div>
        </div>
      </div>

      ${quickExamples}

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-wrap">
              <h2>Tiền bán hàng theo 6 kênh</h2>
              <p>Bấm vào từng kênh để lọc đơn · Nhãn đỏ báo kênh đang bị hụt hoặc trễ tiền</p>
            </div>
          </div>
          <div class="card-body">
            ${renderChannelAnalytics(ws.channels_6, k.gmv_vnd, true)}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-wrap">
              <h2>Lưu ý cho cửa hàng & Gợi ý kênh thu tiền</h2>
              <p>So sánh khách quan cách xử lý phù hợp nhất và dịch vụ VPBank gần nhất</p>
            </div>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
            ${
              ws.fraud_flags.length
                ? ws.fraud_flags
                    .slice(0, 2)
                    .map(
                      (f) => `
                  <div class="alert-box ${esc(f.severity)}">
                    <div>
                      <strong>${esc(f.title)}</strong>
                      <div style="margin-top:2px;font-size:12.25px;">${esc(f.detail)}</div>
                    </div>
                  </div>`
                    )
                    .join("")
                : '<div class="alert-box brand"><div><strong>Tài khoản an toàn:</strong> Không có giao dịch thẻ hay tiền ngoài bán hàng bất thường.</div></div>'
            }
            ${
              k.period_adjustments_vnd !== 0
                ? `<div class="alert-box info">
                    <div>
                      <strong>Chi phí quảng cáo / phí kỳ sàn trừ riêng: ${fmtVnd(k.period_adjustments_vnd)}</strong>
                      <div style="margin-top:2px;font-size:12px;">Đã tách riêng khỏi từng đơn bán hàng để không làm sai lệch tiền đơn lẻ.</div>
                    </div>
                  </div>`
                : ""
            }
            <div class="fit-list">
              ${ws.vpbank_fit
                .slice(0, 2)
                .map(
                  (rec) => `
                <div class="fit-item">
                  <div class="fit-item-head">
                    <strong>${esc(rec.product)}</strong>
                    <span class="badge ${rec.priority === "Cao" ? "badge-ok" : "badge-neutral"}">${rec.is_market_first ? "So sánh khách quan" : `Gợi ý ${esc(rec.priority.toLowerCase())}`}</span>
                  </div>
                  ${
                    rec.is_market_first && rec.market_best_vi
                      ? `<p style="margin:5px 0 4px;">${esc(rec.market_best_vi)}</p>
                         <div class="fit-compare-line"><strong style="color:var(--brand);font-size:12px;">Phương án VPBank gần nhất:</strong> ${esc(rec.vpbank_closest_vi || rec.reason)}</div>`
                      : `<p>${esc(rec.reason)}</p>`
                  }
                </div>`
                )
                .join("")}
            </div>
            <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">
              Tham chiếu tóm tắt dịch vụ VPBank công bố ngày 07/12/2026 (không lấy biểu phí giả lập áp cho VPBank; các kết nối bảng kê tự động là giả định minh họa).
            </div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Đơn hàng đang thiếu hoặc lệch tiền (${topExceptions.length}/${k.exception_orders} đơn)</h2>
            <p>Ưu tiên xếp các đơn liên quan tiền khách hàng và số tiền lớn lên trước</p>
          </div>
          <button class="btn btn-sm btn-soft-brand" id="goto-exceptions-btn" type="button">Xem tất cả đơn →</button>
        </div>
        <div class="table-wrap">
          ${renderOrderTableHtml(topExceptions)}
        </div>
      </section>
    `;
  }

  function renderOrderTableHtml(orders) {
    if (!orders.length) {
      return '<div class="empty-state">Không có đơn hàng nào trong mục này.</div>';
    }
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>Đơn hàng</th>
            <th>Kênh thu</th>
            <th>Tình trạng</th>
            <th>Mức độ</th>
            <th class="right">Phải thu về</th>
            <th class="right">Số tiền lệch</th>
            <th class="right">Chi tiết</th>
          </tr>
        </thead>
        <tbody>
          ${orders
            .map(
              (o) => `
            <tr class="row-click" data-open-order="${esc(o.order_id)}">
              <td>
                <div class="mono" style="font-weight:700;color:var(--text);">${esc(o.order_id)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);">${esc(o.order_time.slice(0, 10))}</div>
              </td>
              <td>
                <div style="font-weight:600;color:var(--text);">${esc(o.provider_code)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);">${esc(o.channel_group_vi)}</div>
              </td>
              <td>
                <div style="font-weight:600;color:${o.is_exception ? "var(--text)" : "var(--brand)"};">${esc(o.root_cause_name_vi)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);">${
                  o.requires_two_approvers && o.is_exception
                    ? "Cần 2 người duyệt · " + esc(o.default_owner_vi)
                    : o.overdue_days > 0
                    ? `Trễ ${o.overdue_days} ngày · ${esc(o.default_owner_vi)}`
                    : esc(o.default_owner_vi)
                }</div>
              </td>
              <td>${priorityBadge(o.priority)}</td>
              <td class="right num">${fmtVnd(o.contractual_net_vnd)}</td>
              <td class="right">${exposureSpan(o.open_exposure_vnd)}</td>
              <td class="right">
                <button class="btn btn-sm ${o.is_exception ? "btn-soft-brand" : ""}" data-open-order="${esc(o.order_id)}" type="button">${o.is_exception ? "Xem & xử lý" : "Xem"}</button>
              </td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  // ===== VIEW 2: ORDERS & EXCEPTIONS LIST =====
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
            <h2>Danh sách đơn của ${esc(ws.merchant.merchant_name)} (${list.length} đơn)</h2>
            <p>Lọc nhanh các đơn theo mức độ ưu tiên xử lý hoặc xuất danh sách ra file Excel (.csv) để gửi đối tác</p>
          </div>
          <button class="btn btn-sm btn-soft-brand" id="btn-export-csv" type="button">Xuất bảng Excel (.csv)</button>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="toolbar">
            <input class="input" id="order-search-input" type="search" placeholder="Tìm mã đơn, đơn vị giao hàng, cổng thu..." value="${esc(state.orderQuery)}" style="min-width:240px;">
            <select class="select" id="order-rc-select">
              <option value="ALL">Tất cả vấn đề (${ws.kpis.exception_orders} đơn lệch)</option>
              ${rcOptions}
            </select>
            <select class="select" id="order-ch-select">
              <option value="ALL">Tất cả 6 kênh bán</option>
              ${ws.channels_6
                .map((c) => `<option value="${esc(c.key)}" ${state.orderChannel === c.key ? "selected" : ""}>${esc(c.label)} (${c.orders})</option>`)
                .join("")}
            </select>
          </div>

          <div class="chip-bar" id="priority-chip-bar">
            <button class="chip ${state.orderOnlyExc && state.orderPriority === "ALL" ? "active" : ""}" data-exc="1" data-prio="ALL" type="button">Đơn đang lệch (${ws.kpis.exception_orders})</button>
            <button class="chip ${!state.orderOnlyExc && state.orderPriority === "ALL" ? "active" : ""}" data-exc="0" data-prio="ALL" type="button">Tất cả đơn (${ws.kpis.total_orders})</button>
            <button class="chip ${state.orderPriority === "P0" ? "active" : ""}" data-exc="1" data-prio="P0" type="button">Khẩn cấp</button>
            <button class="chip ${state.orderPriority === "P1" ? "active" : ""}" data-exc="1" data-prio="P1" type="button">Ưu tiên cao</button>
            <button class="chip ${state.orderPriority === "P2" ? "active" : ""}" data-exc="1" data-prio="P2" type="button">Cảnh báo</button>
            <button class="chip ${state.orderPriority === "P3" ? "active" : ""}" data-exc="1" data-prio="P3" type="button">Nhắc sổ sách</button>
            <button class="chip ${state.orderPriority === "P4" ? "active" : ""}" data-exc="0" data-prio="P4" type="button">Đơn ổn định</button>
          </div>
        </div>
        <div class="table-wrap">
          ${renderOrderTableHtml(list.slice(0, 60))}
        </div>
      </section>
    `;
  }

  // ===== VIEW 3: TWO-PERSON APPROVALS =====
  function renderApprovalsView() {
    const roleObj = currentRoleObj();
    const canDecide = state.role === "merchant_accountant" || state.role === "merchant_owner";
    const cases = state.approvals;

    return `
      <div class="alert-box ${canDecide ? "brand" : "info"}">
        <div>
          <strong>Nguyên tắc an toàn tiền bạc:</strong>
          Khoản tiền trên 1.000.000đ, hoàn tiền cho khách hoặc chỉnh sổ kế toán phải có <strong>2 người duyệt độc lập</strong> (ví dụ Kế toán duyệt bước 1 → Chủ cửa hàng duyệt bước 2).
          ${
            canDecide
              ? ` Bạn đang thao tác với tên <strong>${esc(roleObj.actor_name)}</strong>.`
              : ` Góc nhìn <strong>${esc(roleObj.label_vi)}</strong> chỉ xem tiến độ, không duyệt thay cửa hàng.`
          }
        </div>
      </div>

      ${
        !cases.length
          ? '<div class="card"><div class="empty-state">Hiện không có hồ sơ nào chờ duyệt. Khi kiểm tra một đơn bị lệch, bấm "Tạo yêu cầu xử lý" để đưa vào đây.</div></div>'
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
        ? `Duyệt 2 người · Người 1: ${c.approver_1 || "Chưa duyệt"} · Người 2: ${c.approver_2 || "Chưa duyệt"}`
        : `Duyệt 1 người · Người duyệt: ${c.approver_1 || "Chưa duyệt"}`;

    let actionControls = "";
    if (canDecide) {
      if (c.status === "PENDING" || c.status === "AWAITING_SECOND_APPROVER") {
        const isL2 = c.status === "AWAITING_SECOND_APPROVER";
        actionControls = `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <input class="input" id="note-${esc(c.approval_id)}" type="text" placeholder="Ghi chú thêm (hoặc ghi lý do nếu từ chối)..." style="flex:1;min-width:220px;">
            <button class="btn btn-primary btn-sm" data-decide="approve" data-aid="${esc(c.approval_id)}" type="button">${isL2 ? "Duyệt bước 2 (Chốt)" : "Đồng ý duyệt bước 1"}</button>
            <button class="btn btn-soft-danger btn-sm" data-decide="reject" data-aid="${esc(c.approval_id)}" type="button">Từ chối</button>
          </div>`;
      } else if (c.status === "APPROVED") {
        actionControls = `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <input class="input mono" id="proof-${esc(c.approval_id)}" type="text" placeholder="Nhập mã giao dịch / chứng từ đã xử lý (VD: UNC-2026-0047)" style="flex:1;min-width:240px;">
            <button class="btn btn-primary btn-sm" data-close-aid="${esc(c.approval_id)}" type="button">Lưu mã & Hoàn tất</button>
          </div>`;
      } else if (c.status === "CLOSED") {
        actionControls = `<div style="margin-top:8px;font-size:12.5px;color:var(--brand);"><strong>Đã xử lý xong</strong> · Mã chứng từ: <span class="mono">${esc(c.closure_proof_ref)}</span></div>`;
      }
    }

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${priorityBadge(prop.priority || "P2")}
            <strong class="mono">${esc(c.order_id)}</strong>
            <span style="font-weight:700;">${esc(c.root_cause_name_vi || prop.root_cause_summary || "Yêu cầu xử lý")}</span>
            <span class="badge ${st.cls}">${esc(st.label)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <strong class="num" style="font-size:15px;">${fmtVnd(prop.amount_at_stake_vnd ?? Math.abs(c.open_exposure_vnd || 0))}</strong>
            <button class="btn btn-sm" data-open-order="${esc(c.order_id)}" type="button">Xem đơn</button>
          </div>
        </div>
        <div class="card-body">
          <div style="font-size:13px;color:var(--text-secondary);">${esc(prop.draft_text || prop.recommended_action || "")}</div>
          <div style="margin-top:8px;font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            <span>${esc(stepText)}</span>
            <span>Phụ trách: <strong>${esc(c.default_owner_vi || prop.accountable_owner || "Kế toán")}</strong></span>
          </div>
          ${actionControls}
        </div>
      </article>`;
  }

  // ===== VIEW 4: NON-SALES MONEY & RISK =====
  function renderAmlView() {
    const isPortfolioScope = state.role === "bank_rm" || state.role === "ops_auditor";
    const lines = isPortfolioScope && state.portfolio
      ? state.portfolio.aml_feed
      : (state.workspace?.non_sales_lines || []);
    const flags = state.workspace?.fraud_flags || [];

    const topups = lines.filter((x) => x.category === "OWNER_TOPUP");
    const unid = lines.filter((x) => x.category === "UNIDENTIFIED_TRANSFER");
    const periodAdjs = state.workspace?.period_adjustments || [];
    const periodAdjSum = state.workspace?.kpis?.period_adjustments_vnd || 0;

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Tiền chủ shop tự nạp vốn</div>
          <div class="kpi-value num danger">${topups.length} khoản</div>
          <div class="kpi-sub"><span>Tổng ${fmtVnd(topups.reduce((a, b) => a + Number(b.amount_vnd || 0), 0))} (đã tách riêng)</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Chuyển khoản quên ghi mã đơn</div>
          <div class="kpi-value num">${unid.length} khoản</div>
          <div class="kpi-sub"><span>Tổng ${fmtVnd(unid.reduce((a, b) => a + Number(b.amount_vnd || 0), 0))}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Phí quảng cáo sàn trừ chung kỳ</div>
          <div class="kpi-value num">${periodAdjs.length} khoản</div>
          <div class="kpi-sub"><span>Tổng ${fmtVnd(periodAdjSum)} (không đổ vào đơn lẻ)</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Lời khuyên cho cửa hàng</div>
          <div class="kpi-value" style="font-size:17px;">Tách tài khoản bán hàng</div>
          <div class="kpi-sub"><span>Không dùng chung với tiền chi tiêu cá nhân</span></div>
        </div>
      </div>

      ${
        periodAdjs.length
          ? `<section class="card">
              <div class="card-header">
                <div class="card-title-wrap">
                  <h2>Chi phí quảng cáo / phí chung sàn trừ theo đợt (${periodAdjs.length} khoản)</h2>
                  <p>Các khoản này không gắn với đơn hàng cụ thể nên đã được tách riêng, tránh báo thiếu tiền oan cho từng đơn</p>
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Mã đợt trả tiền</th>
                      <th>Sàn / Đối tác</th>
                      <th>Nội dung khấu trừ</th>
                      <th class="right">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${periodAdjs
                      .map(
                        (a) => `
                      <tr>
                        <td class="mono">${esc(a.settlement_id)}</td>
                        <td><strong>${esc(a.provider_code)}</strong></td>
                        <td>${esc(a.description)}</td>
                        <td class="right num" style="font-weight:700;color:var(--danger);">${fmtVnd(a.amount_vnd)}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
            </section>`
          : ""
      }

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Các khoản tiền vào tài khoản nhưng không phải tiền bán hàng (${lines.length} dòng)</h2>
            <p>Hệ thống tự động nhận diện để không cộng nhầm vào doanh thu của quán</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Ngày nhận</th>
                <th>Cửa hàng</th>
                <th>Loại giao dịch</th>
                <th class="right">Số tiền</th>
                <th>Nội dung chuyển khoản</th>
                <th>Gợi ý</th>
              </tr>
            </thead>
            <tbody>
              ${
                lines.length
                  ? lines
                      .map(
                        (n) => `
                    <tr>
                      <td class="num">${esc(n.booking_date)}</td>
                      <td><strong>${esc(n.merchant_name)}</strong></td>
                      <td><span class="badge ${n.aml_risk === "high" ? "badge-p0" : n.aml_risk === "medium" ? "badge-p2" : "badge-neutral"}">${esc(n.category_vi)}</span></td>
                      <td class="right num" style="font-weight:700;">${fmtVnd(n.amount_vnd)}</td>
                      <td style="font-size:12.5px;">${esc(n.description)}</td>
                      <td style="font-size:12px;color:var(--text-secondary);max-width:280px;">${esc(n.advisory_vi)}</td>
                    </tr>`
                      )
                      .join("")
                  : '<tr><td colspan="6"><div class="empty-state">Không phát hiện khoản tiền cá nhân nào trộn lẫn trong tài khoản bán hàng.</div></td></tr>'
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
            <h2>Tải file bảng kê bán hàng (.csv hoặc .xlsx)</h2>
            <p>Dành cho cửa hàng xuất file từ phần mềm bán hàng — hệ thống tự tính phí và kiểm tra số tiền thực nhận</p>
          </div>
        </div>
        <div class="card-body">
          <div class="upload-zone">
            <div style="font-weight:700;font-size:15px;margin-bottom:6px;">Chọn file Excel hoặc CSV từ máy tính của bạn</div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:16px;">Hoặc bấm <strong>"Dùng thử file mẫu"</strong> để xem hệ thống chạy thử ngay 3 đơn hàng</div>
            <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
              <input id="csv-file-input" type="file" accept=".csv,.xlsx,.xlsm" class="input" style="max-width:290px;">
              <button class="btn btn-primary" id="btn-upload-submit" type="button">Tải lên & Kiểm tra</button>
              <button class="btn btn-soft-brand" id="btn-upload-sample" type="button">Dùng thử file mẫu (3 đơn)</button>
            </div>
          </div>

          ${
            res
              ? `
            <div style="margin-top:18px;">
              <div class="alert-box brand" style="margin-bottom:12px;">
                <div>
                  <strong>Đã đọc xong ${res.ingested_count} đơn từ file ${esc(res.filename)}</strong> ·
                  Tổng tiền bán: <strong>${fmtVnd(res.total_value_vnd)}</strong> ·
                  Dự kiến thu về sau phí: <strong>${fmtVnd(res.total_estimated_net_vnd)}</strong>.
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Mã đơn</th>
                      <th>Kênh bán</th>
                      <th>Đối tác</th>
                      <th>Ngày giờ</th>
                      <th class="right">Tiền đơn hàng</th>
                      <th class="right">Phí dự kiến</th>
                      <th class="right">Tiền thực về</th>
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
                        <td class="right num">${fmtVnd(r.estimated_fee_vnd)}</td>
                        <td class="right num" style="font-weight:700;color:var(--brand);">${fmtVnd(r.estimated_net_vnd)}</td>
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
    if (!p) return '<div class="empty-state">Đang tải danh sách 40 cửa hàng...</div>';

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
            <div class="kpi-label">Tổng doanh số 40 cửa hàng</div>
            <div class="kpi-value num">${fmtShortVnd(p.total_gmv_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>${p.total_orders.toLocaleString("vi-VN")} đơn hàng</span><span>01/09 – 02/12/2026</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon danger">${kpiIcon("alert")}</div>
            <span class="badge badge-p1">${p.total_exceptions} đơn lệch</span>
          </div>
          <div>
            <div class="kpi-label">Tổng tiền đang lệch</div>
            <div class="kpi-value num danger">${fmtVnd(p.total_open_exposure_vnd)}</div>
          </div>
          <div class="kpi-sub"><span>Cơ hội tư vấn gói thu hộ VPBank</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon warn">${kpiIcon("shield")}</div>
            <span class="badge badge-p0">${p.total_aml_alerts} khoản</span>
          </div>
          <div>
            <div class="kpi-label">Trộn tiền cá nhân / nạp vốn</div>
            <div class="kpi-value num">${p.total_aml_alerts} giao dịch</div>
          </div>
          <div class="kpi-sub"><span>Tư vấn mở TK kinh doanh riêng</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div class="kpi-icon info">${kpiIcon("lock")}</div>
            <span class="badge ${p.unlocked_sme_count > 0 ? "badge-ok" : "badge-neutral"}">${p.unlocked_sme_count}/${p.total_merchants} đồng ý</span>
          </div>
          <div>
            <div class="kpi-label">Đã mở chia sẻ vay vốn</div>
            <div class="kpi-value num">${p.unlocked_sme_count} / ${p.total_merchants}</div>
          </div>
          <div class="kpi-sub"><span>Chỉ mở khi Chủ shop cho phép</span></div>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Doanh số & tiền lệch theo 6 kênh (Toàn bộ 40 cửa hàng)</h2>
          </div>
        </div>
        <div class="card-body">
          ${renderChannelAnalytics(p.channels_6, p.total_gmv_vnd, false)}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Danh sách 40 Cửa hàng (${rows.length} hiển thị)</h2>
            <p>Số liệu doanh thu phục vụ vay vốn luôn được bảo mật cho tới khi Chủ cửa hàng bật chia sẻ</p>
          </div>
          <div class="toolbar">
            <input class="input" id="portfolio-search-input" type="search" placeholder="Tìm tên quán, ngành, tỉnh thành..." value="${esc(state.portfolioQuery)}" style="min-width:220px;">
            <div class="chip-bar" id="portfolio-filter-bar">
              <button class="chip ${state.portfolioFilter === "ALL" ? "active" : ""}" data-pf="ALL" type="button">Tất cả (40)</button>
              <button class="chip ${state.portfolioFilter === "P0" ? "active" : ""}" data-pf="P0" type="button">Có đơn khẩn cấp</button>
              <button class="chip ${state.portfolioFilter === "AML" ? "active" : ""}" data-pf="AML" type="button">Trộn tiền cá nhân</button>
              <button class="chip ${state.portfolioFilter === "UNLOCKED" ? "active" : ""}" data-pf="UNLOCKED" type="button">Đã mở vay vốn</button>
            </div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Cửa hàng</th>
                <th>Ngành & Khu vực</th>
                <th class="right">Đơn đúng hẹn</th>
                <th class="right">Tiền đang lệch</th>
                <th>Gói VPBank phù hợp</th>
                <th>Doanh thu xét vay</th>
                <th class="right">Xem</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (m) => `
                <tr>
                  <td>
                    <div style="font-weight:700;">${esc(m.merchant_name)}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);">${m.total_orders} đơn${m.aml_alert_count > 0 ? ' · <span style="color:var(--danger);font-weight:600;">Có tiền cá nhân</span>' : ""}</div>
                  </td>
                  <td>
                    <div>${esc(m.industry_name)}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);">${esc(m.city)}</div>
                  </td>
                  <td class="right num" style="font-weight:700;color:${Number(m.match_rate_pct) >= 88 ? "var(--brand)" : "var(--warn)"};">${esc(m.match_rate_pct)}%</td>
                  <td class="right num" style="font-weight:700;color:${m.open_exposure_abs_vnd > 0 ? "var(--danger)" : "var(--text-muted)"};">${fmtVnd(m.open_exposure_abs_vnd)}</td>
                  <td>
                    ${(m.vpbank_fit || [])
                      .slice(0, 2)
                      .map((f) => `<span class="badge badge-neutral" style="margin:2px 2px 2px 0;">${esc(f.product.replace("VPBank ", ""))}</span>`)
                      .join("")}
                  </td>
                  <td>
                    ${
                      m.sme_lending_locked
                        ? '<span class="badge badge-neutral">Đang khóa · Chờ chủ shop mở</span>'
                        : `<span class="badge badge-ok">Đã mở: ${fmtVnd(m.verified_revenue_for_lending_vnd)}</span>`
                    }
                  </td>
                  <td class="right">
                    <button class="btn btn-sm btn-soft-brand" data-rm-inspect="${esc(m.merchant_id)}" type="button">Xem quán</button>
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

  // ===== VIEW 7: LOAN SHARING CONSENT & ACTIVITY HISTORY =====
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
            <h2>Quyền chia sẻ dữ liệu của ${esc(ws.merchant.merchant_name)}</h2>
            <p>${
              isOwner
                ? "Bạn đang là Chủ cửa hàng — có thể bật hoặc tắt chia sẻ doanh thu xét vay bất cứ lúc nào."
                : "Chỉ Chủ cửa hàng mới bấm đổi được các nút này (đổi góc nhìn ở góc phải trên sang Chủ cửa hàng để bật thử)."
            }</p>
          </div>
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
                    <span class="badge ${granted ? "badge-ok" : "badge-neutral"}">${granted ? "Đang bật" : "Đang tắt"}</span>
                  </div>
                  <p style="margin:0;font-size:12.5px;color:var(--text-secondary);">${esc(meta.desc)}</p>
                  <div style="margin-top:auto;padding-top:4px;">
                    <button class="btn btn-sm ${granted ? "" : "btn-primary"}" data-consent-scope="${esc(c.scope)}" data-consent-next="${granted ? "0" : "1"}" ${isOwner ? "" : "disabled"} type="button">
                      ${isOwner ? (granted ? "Tắt chia sẻ" : "Bật chia sẻ") : "Chỉ Chủ cửa hàng được bật"}
                    </button>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-wrap">
            <h2>Lịch sử thao tác trên hệ thống (${filteredEvents.length} dòng)</h2>
            <p>Mọi thao tác kiểm tra, duyệt đơn và bật/tắt chia sẻ đều được lưu cố định, không ai sửa xóa được</p>
          </div>
          <div class="toolbar">
            <input class="input" id="audit-order-filter" type="search" placeholder="Tìm theo mã đơn (VD: ORD-00047)" value="${esc(state.auditOrderFilter)}" style="min-width:210px;">
            <button class="btn btn-sm btn-soft-brand" id="btn-export-evpack" type="button">Tải hồ sơ chứng từ</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Hoạt động</th>
                <th>Người thực hiện</th>
                <th>Đơn hàng</th>
                <th>Chi tiết</th>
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
                        <td class="mono">${ev.order_id ? `<a href="#" data-open-order="${esc(ev.order_id)}" style="color:var(--brand);font-weight:700;text-decoration:none;">${esc(ev.order_id)}</a>` : "—"}</td>
                        <td style="font-size:12.5px;color:var(--text-secondary);">${formatAuditSummary(ev)}</td>
                      </tr>`;
                      })
                      .join("")
                  : '<tr><td colspan="5"><div class="empty-state">Chưa có thao tác mới nào được ghi nhận trong phiên này.</div></td></tr>'
              }
            </tbody>
          </table>
        </div>
      </section>

      ${
        !isOwner || isMerchantRole
          ? `
        <details class="tech-details">
          <summary>
            <span>Công cụ kiểm thử bảo mật phân quyền (dành cho giám khảo kỹ thuật)</span>
            <span style="color:var(--text-muted);font-size:11.5px;">Mở xem ▾</span>
          </summary>
          <div class="tech-details-body">
            <div style="font-size:12.5px;color:var(--text-secondary);">
              Bấm các nút dưới đây để kiểm chứng máy chủ tự động chặn truy cập trái quyền bằng lỗi <strong>HTTP 403</strong> và lưu vết vào Lịch sử thao tác:
            </div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              ${
                !isOwner
                  ? `<button class="btn btn-sm btn-soft-danger" id="btn-test-consent-403" type="button">Thử bật chia sẻ vay vốn trái quyền (Chặn 403)</button>`
                  : ""
              }
              ${
                isMerchantRole
                  ? `<button class="btn btn-sm btn-soft-danger" id="btn-test-cross-tenant" data-target-mid="${esc(otherMerchant)}" type="button">Thử xem dữ liệu cửa hàng khác ${esc(otherMerchant)} (Chặn 403)</button>`
                  : ""
              }
            </div>
          </div>
        </details>`
          : ""
      }
    `;
  }

  function formatAuditSummary(ev) {
    const p = ev.payload || {};
    if (ev.action === "ai_order_investigated") {
      return `Kiểm tra đơn: <strong>${esc(p.root_cause_name_vi || p.root_cause_code)}</strong> · ${p.open_exposure_vnd > 0 ? `Thiếu ${fmtVnd(p.open_exposure_vnd)}` : p.open_exposure_vnd < 0 ? `Thu dư ${fmtVnd(Math.abs(p.open_exposure_vnd))}` : "Khớp đủ"}.`;
    }
    if (ev.action === "cross_tenant_blocked") {
      return `Đã chặn yêu cầu xem chéo từ cửa hàng <strong>${esc(p.scoped_merchant_id)}</strong> sang <strong>${esc(p.attempted_merchant_id)}</strong>.`;
    }
    if (ev.action === "consent_modify_denied") {
      return `Đã chặn quyền <strong>${esc(p.role)}</strong> tự ý bật chia sẻ dữ liệu của Chủ cửa hàng.`;
    }
    if (ev.action === "file_ingested") {
      return `Tải lên file <strong>${esc(p.filename)}</strong> (${esc(p.ingested_count)} đơn hàng).`;
    }
    if (p.proof_ref) {
      return `Hoàn tất hồ sơ với mã chứng từ <span class="mono">${esc(p.proof_ref)}</span>.`;
    }
    if (p.scope !== undefined) {
      const meta = CONSENT_META[p.scope]?.title || p.scope;
      return `<strong>${esc(meta)}</strong> → ${p.granted ? "Đã bật" : "Đã tắt"}.`;
    }
    if (p.note) return esc(p.note);
    const ids = (ev.source_record_ids || []).slice(0, 4).join(", ");
    return ids ? `Mã chứng từ: <span class="mono">${esc(ids)}</span>` : "Đã lưu lịch sử.";
  }

  // ===== ORDER & AI HELPER DRAWER (PROGRESSIVE DISCLOSURE) =====
  async function openOrderDrawer(orderId) {
    state.drawerOrderId = orderId;
    state.drawerDetail = null;
    state.drawerInvestigation = null;
    const backdrop = document.getElementById("order-drawer-backdrop");
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    document.getElementById("drawer-order-title").textContent = `Đơn hàng ${orderId}`;
    document.getElementById("drawer-order-sub").textContent = "Đang kiểm tra đường đi của tiền...";
    document.getElementById("drawer-body").innerHTML = '<div class="empty-state">Đang tải thông tin đơn hàng...</div>';
    document.getElementById("drawer-foot").innerHTML = "";

    try {
      const detail = await apiFetch(`/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(orderId)}`);
      state.drawerDetail = detail;
      renderDrawer();
    } catch (err) {
      document.getElementById("drawer-body").innerHTML = `<div class="alert-box high"><div><strong>Không tải được đơn hàng:</strong> ${esc(err.message)}</div></div>`;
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
    const totalFees = Number(b.processing_fee_vnd || 0) + Number(b.commission_vnd || 0) + Number(b.withholding_vnd || 0) + Number(b.shipping_Fee_merchant_vnd || 0);

    document.getElementById("drawer-order-title").innerHTML =
      `Đơn ${esc(s.order_id)} · ${esc(s.root_cause_name_vi)} ${priorityBadge(s.priority)}`;
    document.getElementById("drawer-order-sub").textContent =
      `${s.merchant_name} · Kênh ${s.provider_code} · Người mua: ${s.buyer_masked.name} (${s.buyer_masked.phone})`;

    const diffHeadline =
      s.open_exposure_vnd > 0
        ? `Đang thiếu <strong>${fmtVnd(s.open_exposure_vnd)}</strong> chưa về tài khoản`
        : s.open_exposure_vnd < 0
        ? `Đang thu dư <strong>${fmtVnd(Math.abs(s.open_exposure_vnd))}</strong> cần hoàn hoặc đối trừ`
        : s.is_exception
        ? `Tiền thực nhận đã đủ nhưng <strong>sổ kế toán ghi nhận chưa khớp</strong>`
        : `Đơn hàng bình thường — <strong>không bị thiếu tiền</strong>`;

    const bodyEl = document.getElementById("drawer-body");
    bodyEl.innerHTML = `
      <!-- 1. 3-Second Plain-Vietnamese Summary Card -->
      <div class="plain-summary-hero ${s.is_exception ? "is-exc" : "is-ok"}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div style="font-size:14.5px;color:var(--text);">${diffHeadline}</div>
          <span class="badge ${s.requires_two_approvers && s.is_exception ? "badge-p0" : "badge-neutral"}">
            ${s.requires_two_approvers && s.is_exception ? "Cần 2 người duyệt xử lý" : `Phụ trách: ${esc(s.default_owner_vi)}`}
          </span>
        </div>
        <div class="math-grid" style="margin-top:4px;">
          <div class="math-cell"><span>Khách thanh toán</span><strong class="num">${fmtVnd(b.customer_payable_vnd)}</strong></div>
          <div class="math-cell"><span>Phí đối tác / sàn</span><strong class="num">-${fmtVnd(totalFees)}</strong></div>
          <div class="math-cell"><span>Tiền phải về túi</span><strong class="num" style="color:var(--brand);">${fmtVnd(s.contractual_net_vnd)}</strong></div>
          <div class="math-cell"><span>Thực tế đã nhận</span><strong class="num">${fmtVnd(s.actual_received_vnd)}</strong></div>
        </div>
        ${
          s.vat_registered && s.vat_amount_vnd > 0
            ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                Cửa hàng có đăng ký hóa đơn thuế · Phần thuế GTGT tách trong đơn (${Math.round((s.vat_rate_bps || 0) / 100)}%): <strong class="num">${fmtVnd(s.vat_amount_vnd)}</strong>
              </div>`
            : ""
        }
        ${
          s.assumed_card_rail
            ? `<div style="font-size:12px;color:var(--warn-ink);margin-top:2px;">
                Lưu ý tạm tính: phí thẻ chưa khớp biểu nội địa hay quốc tế nên đang tạm tính theo mức thẻ nội địa để nhân viên kiểm tra lại.
              </div>`
            : ""
        }
      </div>

      ${
        d.ops_tickets && d.ops_tickets.length
          ? d.ops_tickets
              .map((tk) => {
                const isClosedMismatch = tk.status === "closed" && s.is_exception;
                const claimed = Number(tk.amount_claimed_vnd || 0);
                return `
              <div class="alert-box ${isClosedMismatch ? "high" : "medium"}">
                <div>
                  <strong>Phiếu ghi chú cũ của nhân viên (${esc(tk.ticket_id)} · ${tk.status === "open" ? "Đang mở theo dõi" : "Ghi đã đóng trên sổ tay"}):</strong>
                  <div style="margin-top:2px;">"${esc(tk.latest_note || tk.symptom || "")}" · Số tiền ghi trên phiếu: <strong>${claimed > 0 ? fmtVnd(claimed) : "Chưa điền số tiền đòi"}</strong>.</div>
                  ${isClosedMismatch ? '<div style="margin-top:3px;font-weight:700;">Cảnh báo: Phiếu sổ tay ghi đã đóng nhưng tiền thực tế vẫn chưa khớp — cần mở xử lý lại!</div>' : ""}
                </div>
              </div>`;
              })
              .join("")
          : ""
      }

      <!-- 2. 5-Stage Money Flow Stepper -->
      <div>
        <div style="font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:8px;">Đường đi của tiền qua 5 bước</div>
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

      <!-- Fuzzy Transfer Candidates if TRANSFER_UNMATCHED -->
      ${
        s.transfer_candidates && s.transfer_candidates.length
          ? `
        <div class="alert-box info" style="flex-direction:column;gap:8px;">
          <strong>Tìm thấy ${s.transfer_candidates.length} khoản chuyển khoản vào ngân hàng có số tiền rất giống đơn này:</strong>
          ${s.transfer_candidates
            .map(
              (tc) => `
            <div style="width:100%;background:var(--surface);border:1px solid var(--info-border);border-radius:8px;padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <div>
                Ngày ${esc(tc.booking_date)} · <strong>${fmtVnd(tc.amount_vnd)}</strong> · Người chuyển: ${esc(tc.counterparty_masked)}
                <div style="font-size:11.5px;color:var(--text-secondary);">${esc(tc.match_reasons.join(" · "))}</div>
              </div>
              <span class="badge badge-ok">Giống ${tc.confidence_pct}%</span>
            </div>`
            )
            .join("")}
        </div>`
          : ""
      }

      <!-- 3. Friendly AI Helper Panel with Quick Q&A + Copyable Claim Message -->
      <div class="ai-panel">
        <div class="ai-panel-head">
          <div>
            <strong style="font-size:14px;color:var(--text);">Trợ lý AI giải thích & soạn nội dung đòi tiền</strong>
            <div style="font-size:12px;color:var(--text-secondary);">Kiểm tra tự động hợp đồng, sao kê ngân hàng và lịch trả tiền của đối tác</div>
          </div>
          <button class="btn btn-primary btn-sm" id="btn-run-ai-inv" type="button">
            ${inv ? "Kiểm tra lại" : "Nhờ AI giải thích ngay"}
          </button>
        </div>

        <div class="chip-bar">
          <button class="chip" data-ai-q="Giải thích dễ hiểu chuyện gì đang xảy ra với đơn này?" type="button">Giải thích dễ hiểu</button>
          <button class="chip" data-ai-q="Soạn giúp tôi tin nhắn đòi tiền / ghi chú xử lý cho đơn này" type="button">Soạn tin nhắn đòi tiền</button>
          <button class="chip" data-ai-q="Vì sao đơn này cần 1 hay 2 người duyệt?" type="button">Quy định người duyệt</button>
          <button class="chip" data-ai-q="Đơn này tính thuế và phiếu theo dõi cũ thế nào?" type="button">Kiểm tra thuế & phiếu cũ</button>
        </div>

        <div class="ai-qa-row">
          <input class="input" id="ai-question-input" type="text" placeholder="Hỏi thêm trợ lý về đơn này (VD: Soạn nội dung gửi bên giao hàng)..." value="${esc(inv?.question || "")}" style="flex:1;min-width:210px;">
          <button class="btn btn-soft-brand btn-sm" id="btn-ask-ai-q" type="button">Gửi câu hỏi</button>
        </div>

        ${
          inv
            ? `
          <div class="ai-explanation">${esc(inv.explanation_vi)}</div>
          <div style="font-size:13px;color:var(--brand-ink);background:var(--surface);padding:10px 12px;border-radius:8px;border:1px solid var(--brand-border);">
            <strong>Việc nên làm tiếp theo:</strong> ${esc(inv.recommended_action_vi)}
          </div>
          ${
            inv.claim_draft_vi
              ? `
            <div class="claim-draft-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:12.5px;color:var(--text);">Nội dung soạn sẵn để gửi đối tác / ghi sổ:</strong>
                <button class="btn btn-sm btn-soft-brand" id="btn-copy-claim-draft" type="button">Sao chép nội dung</button>
              </div>
              <pre class="claim-draft-pre" id="claim-draft-text">${esc(inv.claim_draft_vi)}</pre>
            </div>`
              : ""
          }`
            : `<div style="font-size:12.75px;color:var(--text-secondary);">Bấm <strong>"Nhờ AI giải thích ngay"</strong> hoặc chọn một câu hỏi gợi ý ở trên để xem lời giải thích và tin nhắn đòi tiền soạn sẵn.</div>`
        }
      </div>

      <!-- 4. Progressive Disclosure: Collapsible Technical Proof & 8-Tool Trace for Auditors/Judges -->
      <details class="tech-details">
        <summary>
          <span>Xem chi tiết chứng từ gốc & nhật ký kiểm tra kỹ thuật (${s.evidence_ids.length} mã chứng từ)</span>
          <span style="color:var(--text-muted);font-size:11.5px;">Mở xem ▾</span>
        </summary>
        <div class="tech-details-body">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--text-secondary);">
            <span>Hợp đồng áp dụng: <strong class="mono">${esc(s.contract_id || "Tiền mặt")}</strong></span>
            <span>· Hạn thanh toán (+1 ngày ân hạn): <strong class="num">${esc(s.expected_payout_date || "Trong ngày")}${s.grace_limit_date ? ` (${esc(s.grace_limit_date)})` : ""}</strong></span>
            <span>· Trợ giá sàn: <strong class="num">${fmtVnd(b.discount_platform_vnd)}</strong></span>
            <span>· Thuế GTGT: <strong class="num">${s.vat_registered ? fmtVnd(s.vat_amount_vnd) : "Không đăng ký VAT"}</strong></span>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:700;color:var(--text-secondary);margin-bottom:5px;">Mã chứng từ đối chiếu:</div>
            <div class="evidence-chips">
              ${s.evidence_ids.length ? s.evidence_ids.map((id) => `<span class="ev-chip">${esc(id)}</span>`).join("") : '<span style="color:var(--text-muted);font-size:12px;">Chưa có mã chứng từ</span>'}
            </div>
          </div>
          ${
            inv
              ? `
            <div>
              <div style="font-size:11.5px;font-weight:700;color:var(--text-secondary);margin-bottom:5px;">Nhật ký 8 bước tra cứu chỉ đọc của AI (đã che thông tin cá nhân theo NĐ 13/2023):</div>
              <div class="tool-trace-list">
                ${inv.tool_trace
                  .map(
                    (t) => `
                  <div class="tool-trace-item">
                    <div class="tool-name"><span>${esc(t.tool)}</span><span style="color:var(--text-muted);font-weight:500;">${esc(t.mode)}</span></div>
                    <div style="color:var(--text-secondary);">${esc(t.summary)}</div>
                  </div>`
                  )
                  .join("")}
              </div>
            </div>`
              : ""
          }
        </div>
      </details>
    `;

    const footEl = document.getElementById("drawer-foot");
    const hasOpenApp = (d.existing_approvals || []).some((a) => a.status !== "REJECTED" && a.status !== "CLOSED");
    footEl.innerHTML = `
      <button class="btn btn-sm" id="btn-drawer-download-ev" type="button">Tải file bằng chứng</button>
      <div style="display:flex;align-items:center;gap:8px;">
        ${
          s.is_exception && canPropose
            ? `<button class="btn btn-primary btn-sm" id="btn-drawer-create-proposal" type="button">${hasOpenApp ? "Xem trong mục Chờ duyệt →" : "Tạo yêu cầu xử lý & Duyệt"}</button>`
            : !canPropose && s.is_exception
            ? `<span style="font-size:12px;color:var(--text-muted);">Góc nhìn ${esc(currentRoleObj().label_vi)} chỉ xem — không tạo yêu cầu hộ cửa hàng.</span>`
            : '<span class="badge badge-ok">Đơn ổn định · Không cần xử lý</span>'
        }
      </div>
    `;

    async function runAiWithQuestion(questionText = "") {
      const btn = document.getElementById("btn-run-ai-inv");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Đang kiểm tra...";
      }
      try {
        const res = await apiFetch(
          `/v2/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(s.order_id)}/investigate`,
          { method: "POST", body: { create_proposal: false, question: questionText } }
        );
        state.drawerInvestigation = res.investigation;
        await loadCurrentData();
        renderChrome();
        renderDrawer();
        showToast(`Đã kiểm tra xong đơn ${s.order_id}.`);
      } catch (err) {
        showToast(err.message, "error");
        renderDrawer();
      }
    }

    document.getElementById("btn-run-ai-inv")?.addEventListener("click", () => {
      const q = document.getElementById("ai-question-input")?.value?.trim() || "";
      runAiWithQuestion(q);
    });

    document.getElementById("btn-ask-ai-q")?.addEventListener("click", () => {
      const q = document.getElementById("ai-question-input")?.value?.trim() || "";
      runAiWithQuestion(q);
    });

    document.getElementById("ai-question-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runAiWithQuestion(e.currentTarget.value.trim());
      }
    });

    bodyEl.querySelectorAll("[data-ai-q]").forEach((chip) => {
      chip.addEventListener("click", () => {
        runAiWithQuestion(chip.dataset.aiQ);
      });
    });

    document.getElementById("btn-copy-claim-draft")?.addEventListener("click", async () => {
      const txt = inv?.claim_draft_vi || "";
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        showToast("Đã sao chép nội dung! Bạn có thể dán gửi ngay cho đối tác.");
      } catch {
        showToast("Đã chọn nội dung để sao chép.");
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
        showToast(`Đã đưa đơn ${s.order_id} vào mục Chờ duyệt xử lý.`);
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
      a.download = `RevGuard_HoSoChungTu_${state.merchantId}_${orderId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Đã tải hồ sơ chứng từ đơn ${orderId}.`);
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
    root.querySelectorAll("[data-filter-channel]").forEach((el) => {
      el.addEventListener("click", () => {
        state.orderChannel = el.dataset.filterChannel;
        state.orderOnlyExc = false;
        state.orderPriority = "ALL";
        switchView("exceptions");
      });
    });

    root.querySelectorAll("[data-open-order]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openOrderDrawer(el.dataset.openOrder);
      });
    });

    root.querySelector("#kpi-jump-exceptions")?.addEventListener("click", () => {
      state.orderOnlyExc = true;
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

    root.querySelector("#btn-export-csv")?.addEventListener("click", () => {
      const ws = state.workspace;
      if (!ws) return;
      let list = ws.orders;
      if (state.orderOnlyExc) list = list.filter((o) => o.is_exception);
      if (state.orderPriority !== "ALL") list = list.filter((o) => o.priority === state.orderPriority);
      if (state.orderRootCause !== "ALL") list = list.filter((o) => o.root_cause_code === state.orderRootCause);
      if (state.orderChannel !== "ALL") list = list.filter((o) => o.channel_group === state.orderChannel);
      const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const header = [
        "Mã đơn",
        "Ngày đặt",
        "Kênh thu",
        "Đối tác",
        "Tình trạng",
        "Mức độ",
        "Tiền phải thu (VND)",
        "Thực tế đã nhận (VND)",
        "Số tiền lệch (VND)",
        "Thuế GTGT (VND)",
        "Bộ phận xử lý",
        "Việc cần làm",
      ].join(",");
      const lines = list.map((o) =>
        [
          csvCell(o.order_id),
          csvCell(o.order_time.slice(0, 10)),
          csvCell(o.channel_group_vi),
          csvCell(o.provider_code),
          csvCell(o.root_cause_name_vi),
          csvCell((PRIORITY_PLAIN_VI[o.priority] || {}).label || o.priority),
          o.contractual_net_vnd,
          o.actual_received_vnd,
          o.open_exposure_vnd,
          o.vat_amount_vnd || 0,
          csvCell(o.default_owner_vi),
          csvCell(o.default_action_vi),
        ].join(",")
      );
      const csvContent = "\uFEFF" + [header, ...lines].join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DanhSachDon_${state.merchantId}_02-12-2026.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Đã tải file bảng tính (${list.length} đơn) mở trực tiếp bằng Excel.`);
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
          showToast(`Đã cập nhật: ${stLabel}.`);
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
          showToast(`Đã hoàn tất hồ sơ với mã chứng từ ${proof_ref}.`);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    // Upload CSV / Sample
    root.querySelector("#btn-upload-submit")?.addEventListener("click", async () => {
      const inp = document.getElementById("csv-file-input");
      if (!inp?.files?.length) {
        showToast("Bạn hãy chọn một file .csv hoặc .xlsx trước nhé.", "warn");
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
        showToast(`Đã đọc xong ${res.ingested_count} đơn từ file ${res.filename}.`);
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
        showToast("Đã nạp thử thành công 3 đơn hàng mẫu.");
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
          showToast(`Đã ${granted ? "bật" : "tắt"} chia sẻ dữ liệu thành công.`);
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
        showToast(`Đã chặn đúng quy định: ${err.message}`, "warn");
      }
    });

    root.querySelector("#btn-test-cross-tenant")?.addEventListener("click", async (e) => {
      const target = e.currentTarget.dataset.targetMid;
      try {
        await apiFetch(`/v2/merchants/${encodeURIComponent(target)}/workspace`);
      } catch (err) {
        await loadCurrentData();
        renderView();
        showToast(`Đã chặn xem chéo cửa hàng khác: ${err.message}`, "warn");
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
            <strong>Chưa kết nối được dữ liệu.</strong> Vui lòng tải lại trang hoặc kiểm tra máy chủ (${esc(err.message)}).
          </div>
        </div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();

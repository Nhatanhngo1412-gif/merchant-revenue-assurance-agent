(() => {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const API_BASE = String(params.get("api") || window.REVGUARD_API_BASE || "").replace(/\/+$/, "");
  const OFFICER_KEY = "revguard.officerName";

  const STATUS_LABELS = {
    PENDING: "Chờ duyệt",
    AWAITING_SECOND_APPROVER: "Chờ người duyệt 2",
    APPROVED: "Đã đủ duyệt — chờ đóng case",
    REJECTED: "Đã từ chối",
    CLOSED: "Đã đóng",
  };
  const STATUS_SHORT = {
    PENDING: "Chờ duyệt",
    AWAITING_SECOND_APPROVER: "Chờ cấp 2",
    APPROVED: "Đã duyệt",
    REJECTED: "Từ chối",
    CLOSED: "Đã đóng",
  };
  const EXCEPTION_LABELS = {
    COD_NOT_REMITTED: "COD chưa quyết toán",
    REFUND_NOT_SYNCED: "Hoàn tiền chưa đồng bộ",
    FEE_ABOVE_CONTRACT: "Phí vượt hợp đồng",
    SHORT_PAYOUT: "Quyết toán thiếu",
    BOOK_VS_PAYOUT: "Lệch sổ vs payout",
    NO_ACTION_WAIT: "Trong hạn — theo dõi",
    ABSTAIN_MISSING_EVIDENCE: "Chưa đủ bằng chứng",
  };
  const DECISION_ACTION_SET = new Set([
    "approval_created",
    "approval_first_approved",
    "approval_approved",
    "approval_rejected",
    "approval_closed",
  ]);
  const DECISION_LABELS = {
    approve: "Approve",
    reject: "Reject",
    close: "Đóng case",
    created: "Khởi tạo",
  };
  const DECISION_CLASSES = {
    approve: "approve",
    reject: "reject",
    close: "close",
    created: "created",
  };
  const EVENT_ACTION_LABELS = {
    approval_created: "Khởi tạo phê duyệt",
    approval_first_approved: "Duyệt cấp 1/2",
    approval_approved: "Duyệt hoàn tất",
    approval_rejected: "Từ chối đề xuất",
    approval_closed: "Đóng case",
    order_investigated: "Phân tích & tạo đề xuất",
    consent_granted: "Cấp consent",
    consent_revoked: "Thu hồi consent",
    file_ingested: "Nạp tệp dữ liệu",
  };
  const EVENT_ACTION_CLASSES = {
    approval_created: "created",
    approval_first_approved: "approve",
    approval_approved: "approve",
    approval_rejected: "reject",
    approval_closed: "close",
    order_investigated: "created",
    consent_granted: "approve",
    consent_revoked: "reject",
    file_ingested: "created",
  };

  function readOfficerName() {
    try {
      return window.localStorage.getItem(OFFICER_KEY) || "";
    } catch {
      return "";
    }
  }

  function writeOfficerName(value) {
    try {
      window.localStorage.setItem(OFFICER_KEY, value);
    } catch {
      /* localStorage may be unavailable; ignore */
    }
  }

  const state = {
    merchants: [],
    merchantId: params.get("merchant") || "MCH-018",
    officerName: readOfficerName(),
    approvals: [],
    auditEvents: [],
    queue: [],
    dashboard: null,
    filterStatus: "all",
    search: "",
    auditTab: "decisions",
    requestSeq: 0,
    refreshing: false,
    busyApprovalIds: new Set(),
    busyOrders: new Set(),
    highlightedApprovalId: null,
    scrollToApprovalId: null,
    toastTimer: null,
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

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") {
      return window.CSS.escape(String(value));
    }
    return String(value).replace(/["\\]/g, "\\$&");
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

  function fmtDate(iso) {
    if (!iso) return "—";
    const parts = String(iso).slice(0, 10).split("-");
    if (parts.length !== 3) return String(iso);
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function parseDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fmtDateTimeParts(iso) {
    const d = parseDate(iso);
    if (!d) return { date: String(iso || "—"), time: "" };
    const date = d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
    const time = d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    return { date, time };
  }

  function fmtDateTime(iso) {
    const parts = fmtDateTimeParts(iso);
    return parts.time ? `${parts.date} ${parts.time}` : parts.date;
  }

  function timeValue(ts) {
    const d = parseDate(ts);
    return d ? d.getTime() : 0;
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
    }, 4600);
  }

  /* ===== Badge helpers ===== */
  function statusBadge(status) {
    return `<span class="badge badge-status-${escapeHtml(status)}">${escapeHtml(STATUS_LABELS[status] || status || "—")}</span>`;
  }

  function priorityBadge(priority) {
    if (!priority) return `<span class="badge badge-neutral">—</span>`;
    return `<span class="badge badge-prio-${escapeHtml(priority)}">${escapeHtml(priority)}</span>`;
  }

  function exceptionBadge(code) {
    if (!code) return `<span class="badge badge-neutral">—</span>`;
    const label = EXCEPTION_LABELS[code] || code;
    return `<span class="badge badge-code" title="${escapeHtml(label)}">${escapeHtml(code)}</span>`;
  }

  /* ===== Data loading ===== */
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

  async function refreshData({ initial = false, background = false } = {}) {
    const seq = ++state.requestSeq;
    const mid = state.merchantId;
    state.refreshing = true;
    clearError();

    if (initial) {
      byId("loading").classList.remove("hidden");
      byId("content").classList.add("hidden");
      byId("refresh-btn").disabled = true;
    } else if (!background) {
      byId("content").classList.add("is-loading");
      byId("refresh-btn").disabled = true;
      byId("refresh-btn").textContent = "Đang tải…";
    }

    const encodedMerchant = encodeURIComponent(mid);
    try {
      const [approvalsRes, auditRes, dashboardRes] = await Promise.all([
        apiFetch(`/merchants/${encodedMerchant}/approvals`),
        apiFetch(`/merchants/${encodedMerchant}/audit?limit=200`),
        apiFetch(`/merchants/${encodedMerchant}/dashboard`),
      ]);
      if (seq !== state.requestSeq || mid !== state.merchantId) return;

      state.approvals = Array.isArray(approvalsRes.approvals) ? approvalsRes.approvals : [];
      state.auditEvents = Array.isArray(auditRes.events) ? auditRes.events : [];
      state.dashboard = dashboardRes;
      state.queue = Array.isArray(dashboardRes.action_queue) ? dashboardRes.action_queue : [];

      renderContent();
      byId("loading").classList.add("hidden");
      byId("content").classList.remove("hidden", "is-loading");

      const url = new URL(window.location.href);
      url.searchParams.set("merchant", state.merchantId);
      window.history.replaceState({}, "", url);

      if (state.scrollToApprovalId) {
        const targetId = state.scrollToApprovalId;
        state.scrollToApprovalId = null;
        const target = document.querySelector(`[data-approval-id="${cssEscape(targetId)}"]`);
        if (target) {
          window.setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
        }
      }
    } catch (error) {
      if (seq !== state.requestSeq || mid !== state.merchantId) return;
      if (background) {
        showToast(`Không đồng bộ lại được dữ liệu: ${error.message}`, "error");
      } else {
        showError(`Không tải được dữ liệu cho ${mid}: ${error.message}`);
        byId("content").classList.remove("is-loading");
        if (initial) byId("content").classList.add("hidden");
        byId("loading").classList.add("hidden");
      }
    } finally {
      if (seq === state.requestSeq) {
        state.refreshing = false;
        byId("refresh-btn").disabled = false;
        byId("refresh-btn").textContent = "↻ Tải lại";
      }
    }
  }

  function renderContent() {
    renderHeroPills();
    renderKpis();
    renderApprovals();
    renderQueue();
    renderAudit();
  }

  /* ===== Header / KPIs ===== */
  function renderHeroPills() {
    const merchantName = (state.dashboard && state.dashboard.merchant_name) || state.merchantId;
    const officer = state.officerName || "";
    byId("hero-pills").innerHTML = [
      `<span class="pill pill-ok">Audit log: append-only</span>`,
      `<span class="pill pill-info">Merchant: ${escapeHtml(state.merchantId)} · ${escapeHtml(merchantName)}</span>`,
      officer
        ? `<span class="pill pill-ok">Officer: ${escapeHtml(officer)}</span>`
        : `<span class="pill pill-warn">Officer: chưa nhập tên</span>`,
    ].join("");
  }

  function renderKpis() {
    const total = state.approvals.length;
    const pending = state.approvals.filter((a) => a.status === "PENDING").length;
    const awaiting = state.approvals.filter((a) => a.status === "AWAITING_SECOND_APPROVER").length;
    const approved = state.approvals.filter((a) => a.status === "APPROVED").length;
    const rejected = state.approvals.filter((a) => a.status === "REJECTED").length;
    const closed = state.approvals.filter((a) => a.status === "CLOSED").length;
    const auditCount = state.auditEvents.length;

    const cards = [
      {
        tone: "brand",
        label: "Tổng đề xuất",
        value: String(total),
        sub: `${state.queue.length} đơn trong hàng đợi ngoại lệ`,
      },
      {
        tone: "warn",
        label: "Chờ xử lý",
        value: String(pending + awaiting),
        sub: `PENDING ${pending} · Chờ cấp 2 ${awaiting}`,
      },
      {
        tone: "warn",
        label: "Chờ người duyệt 2",
        value: String(awaiting),
        sub: "Người duyệt 2 phải khác tên người duyệt 1",
      },
      {
        tone: "brand",
        label: "Đã đủ duyệt — chờ đóng",
        value: String(approved),
        sub: "Cần proof_ref để đóng case",
      },
      {
        tone: "danger",
        label: "Từ chối · Đã đóng",
        value: `${rejected} · ${closed}`,
        sub: "Kết thúc quy trình · lưu audit_log",
      },
      {
        tone: "violet",
        label: "Sự kiện audit",
        value: String(auditCount),
        sub: "append-only · INSERT only",
      },
    ];

    byId("kpi-grid").innerHTML = cards
      .map(
        (card) => `
        <article class="kpi-card tone-${card.tone}">
          <span class="kpi-label">${card.label}</span>
          <span class="kpi-value">${escapeHtml(card.value)}</span>
          <span class="kpi-sub">${escapeHtml(card.sub)}</span>
        </article>`
      )
      .join("");
  }

  /* ===== Approvals list ===== */
  function filterApprovals() {
    const query = state.search.trim().toLowerCase();
    return state.approvals.filter((item) => {
      const status = item.status || "";
      let statusOk = true;
      if (state.filterStatus === "active") {
        statusOk = status === "PENDING" || status === "AWAITING_SECOND_APPROVER";
      } else if (state.filterStatus !== "all") {
        statusOk = status === state.filterStatus;
      }
      if (!statusOk) return false;
      if (!query) return true;
      const haystack = [
        item.order_id,
        item.approval_id,
        item.proposal_id,
        item.proposal && item.proposal.exception_code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderApprovalSteps(item) {
    const required = Number(item.required_approvers || 1);
    const history = Array.isArray(item.decision_history) ? item.decision_history : [];
    const created = history.find((d) => d.action === "approval_created");
    const latestReject = history.find((d) => d.decision === "reject");

    const step1 = `
      <div class="step done">
        <div class="step-label">1 · Đề xuất</div>
        <div class="step-actor">Engine + AI Agent lập đề xuất</div>
        <div class="step-time">${escapeHtml(created ? fmtDateTime(created.timestamp) : "Đã tạo")}</div>
      </div>`;

    let step2;
    if (item.approver_1) {
      step2 = `
        <div class="step done">
          <div class="step-label">2 · Người duyệt 1/${required}</div>
          <div class="step-actor">${escapeHtml(item.approver_1)}</div>
          <div class="step-time">${escapeHtml(fmtDateTime(item.approver_1_at))}</div>
        </div>`;
    } else if (item.status === "REJECTED") {
      const rejectedBy = latestReject || {};
      step2 = `
        <div class="step rejected">
          <div class="step-label">2 · Người duyệt 1/${required}</div>
          <div class="step-actor">${escapeHtml(rejectedBy.actor_id || "—")} từ chối</div>
          <div class="step-time">${escapeHtml(fmtDateTime(rejectedBy.timestamp))}</div>
        </div>`;
    } else {
      step2 = `
        <div class="step waiting">
          <div class="step-label">2 · Người duyệt 1/${required}</div>
          <div class="step-actor">Đang chờ người duyệt</div>
          <div class="step-time">Chờ chữ ký người duyệt</div>
        </div>`;
    }

    let step3;
    if (required === 2) {
      if (item.approver_2) {
        step3 = `
          <div class="step done">
            <div class="step-label">3 · Người duyệt 2/2</div>
            <div class="step-actor">${escapeHtml(item.approver_2)}</div>
            <div class="step-time">${escapeHtml(fmtDateTime(item.approver_2_at))}</div>
          </div>`;
      } else if (item.status === "REJECTED") {
        step3 = `
          <div class="step rejected">
            <div class="step-label">3 · Người duyệt 2/2</div>
            <div class="step-actor">Không thực hiện</div>
            <div class="step-time">Đề xuất đã bị từ chối</div>
          </div>`;
      } else {
        step3 = `
          <div class="step waiting">
            <div class="step-label">3 · Người duyệt 2/2</div>
            <div class="step-actor">${item.status === "AWAITING_SECOND_APPROVER" ? "Chờ người duyệt 2 (khác tên)" : "Chờ người duyệt 1"}</div>
            <div class="step-time">Bắt buộc 2 người duyệt khác tên</div>
          </div>`;
      }
    } else if (item.approver_1) {
      step3 = `
        <div class="step done">
          <div class="step-label">3 · Hoàn tất</div>
          <div class="step-actor">Đã đủ 1 chữ ký</div>
          <div class="step-time">${escapeHtml(fmtDateTime(item.approver_1_at))}</div>
        </div>`;
    } else if (item.status === "REJECTED") {
      step3 = `
        <div class="step rejected">
          <div class="step-label">3 · Hoàn tất</div>
          <div class="step-actor">Không thực hiện</div>
          <div class="step-time">Đề xuất đã bị từ chối</div>
        </div>`;
    } else {
      step3 = `
        <div class="step waiting">
          <div class="step-label">3 · Hoàn tất</div>
          <div class="step-actor">Chờ chữ ký duy nhất</div>
          <div class="step-time">Yêu cầu 1 người duyệt</div>
        </div>`;
    }

    return `<div class="progress-steps">${step1}${step2}${step3}</div>`;
  }

  function renderApprovalCard(item) {
    const id = item.approval_id;
    const proposal = item.proposal || {};
    const order = item.order || {};
    const required = Number(item.required_approvers || 1);
    const status = item.status || "PENDING";
    const statusClass = status === "AWAITING_SECOND_APPROVER" ? "awaiting" : status.toLowerCase();
    const busy = state.busyApprovalIds.has(id);
    const highlighted = state.highlightedApprovalId === id;
    const history = Array.isArray(item.decision_history) ? item.decision_history : [];
    const latestReject = history.find((d) => d.decision === "reject");
    const latestClose = history.find((d) => d.decision === "close");

    const confidencePct =
      proposal.confidence !== undefined && proposal.confidence !== null
        ? `${Math.round(Number(proposal.confidence) * 100)}%`
        : "—";
    const sourceIds = Array.isArray(proposal.source_record_ids) ? proposal.source_record_ids : [];
    const missingEvidence = Array.isArray(proposal.missing_evidence) ? proposal.missing_evidence : [];
    const orderChannel = [order.channel, order.provider_name].filter(Boolean).join(" · ") || "—";
    const orderValue = order.order_value_vnd !== undefined ? fmtVnd(order.order_value_vnd) : "—";
    const amountAtStake = proposal.amount_at_stake_vnd !== undefined ? fmtVnd(proposal.amount_at_stake_vnd) : "—";
    const officerLabel = state.officerName || "chưa nhập ở thanh trên";

    const proposalBlock = `
      <div class="proposal-block">
        <p class="proposal-summary">${escapeHtml(proposal.root_cause_summary || "Đề xuất xử lý ngoại lệ")}</p>
        <p class="proposal-action">${escapeHtml(proposal.recommended_action || "Xem chi tiết đề xuất và bằng chứng.")}</p>
        <div class="meta-pairs">
          <span>Đội phụ trách: <strong>${escapeHtml(proposal.accountable_owner || "—")}</strong></span>
          <span>Hạn xử lý: <strong>${proposal.deadline_hours !== undefined ? `${escapeHtml(proposal.deadline_hours)} giờ` : "—"}</strong></span>
          <span>Độ tin cậy: <strong>${escapeHtml(confidencePct)}</strong></span>
          <span>Giá trị đơn: <strong>${escapeHtml(orderValue)}</strong></span>
          <span>Kênh / cổng: <strong>${escapeHtml(orderChannel)}</strong></span>
          <span>Rule: <strong>${escapeHtml(proposal.rule_version || "—")}</strong></span>
        </div>
        ${sourceIds.length ? `<div class="source-row"><span>Chứng từ nguồn:</span>${sourceIds.map((sid) => `<span class="chip">${escapeHtml(sid)}</span>`).join("")}</div>` : ""}
        ${missingEvidence.length ? `<div class="source-row"><span>Bằng chứng còn thiếu:</span>${missingEvidence.map((m) => `<span class="badge badge-medium">${escapeHtml(m)}</span>`).join("")}</div>` : ""}
        ${proposal.alternative_explanation ? `<p class="alt-explanation">Giả thuyết khác: ${escapeHtml(proposal.alternative_explanation)}</p>` : ""}
        ${proposal.draft_text ? `<details class="draft-details"><summary>Xem văn bản / hành động đề xuất đầy đủ</summary><pre>${escapeHtml(proposal.draft_text)}</pre></details>` : ""}
      </div>`;

    const stepsHtml = renderApprovalSteps(item);

    let actionHtml = "";
    if (item.can_approve) {
      const waitingSecond = status === "AWAITING_SECOND_APPROVER" && Boolean(item.approver_1);
      const hint = waitingSecond
        ? `Đã có người duyệt cấp 1: <strong>${escapeHtml(item.approver_1)}</strong>. Cần người duyệt cấp 2 <strong>khác tên</strong>.`
        : required === 2
          ? `Đề xuất cần <strong>2 người duyệt khác tên</strong> (P0 / &gt; 1.000.000đ / sửa sổ sách). Người duyệt 2 phải khác người duyệt 1.`
          : `Đề xuất cần <strong>1 người duyệt</strong>. Kiểm tra bằng chứng trước khi quyết định.`;
      actionHtml = `
        <div class="decision-box ${waitingSecond ? "needs-attention" : ""}">
          <div class="decision-hint">
            <span aria-hidden="true">⚠️</span>
            <span><strong>Agent không tự hoàn tiền / sửa sổ.</strong> ${hint}</span>
          </div>
          <label class="form-field" for="note-${escapeHtml(id)}">
            Ghi chú / Lý do <span class="field-optional">(bắt buộc khi Reject)</span>
            <textarea id="note-${escapeHtml(id)}" data-note-for="${escapeHtml(id)}" placeholder="Nhập ghi chú xử lý hoặc lý do từ chối…" ${busy ? "disabled" : ""}></textarea>
          </label>
          <div class="decision-actions">
            <span class="muted">Người duyệt: <strong class="officer-current">${escapeHtml(officerLabel)}</strong></span>
            <div class="decision-actions-right">
              <button class="btn btn-reject" type="button" data-action="reject" data-approval-id="${escapeHtml(id)}" ${busy ? "disabled" : ""}>✕ Reject</button>
              <button class="btn btn-approve" type="button" data-action="approve" data-approval-id="${escapeHtml(id)}" ${busy ? "disabled" : ""}>✓ Approve</button>
            </div>
          </div>
        </div>`;
    } else if (item.can_close) {
      actionHtml = `
        <div class="terminal-banner approved">
          <strong>Đã đủ chữ ký duyệt.</strong> Thực hiện bước xử lý ngoài hệ thống (khiếu nại / hoàn tiền / ghi sổ) rồi đóng case kèm mã chứng từ <code>proof_ref</code>.
        </div>
        <div class="decision-box">
          <div class="form-row-inline">
            <label class="form-field" for="proof-${escapeHtml(id)}">
              Mã chứng từ đóng case (proof_ref) — bắt buộc
              <input id="proof-${escapeHtml(id)}" data-proof-for="${escapeHtml(id)}" type="text" placeholder="VD: VPB-CLAIM-20261215-047" ${busy ? "disabled" : ""}>
            </label>
            <div class="form-submit-cell">
              <button class="btn btn-close-case" type="button" data-action="close" data-approval-id="${escapeHtml(id)}" ${busy ? "disabled" : ""}>Đóng case kèm bằng chứng</button>
            </div>
          </div>
        </div>`;
    } else if (status === "REJECTED") {
      const rejectedBy = latestReject || {};
      actionHtml = `
        <div class="terminal-banner rejected">
          <strong>Đã từ chối</strong>${rejectedBy.actor_id ? ` bởi <strong>${escapeHtml(rejectedBy.actor_id)}</strong>` : ""}${rejectedBy.timestamp ? ` lúc ${escapeHtml(fmtDateTime(rejectedBy.timestamp))}` : ""}${rejectedBy.comment ? ` — Lý do: “${escapeHtml(rejectedBy.comment)}”` : ""}.
          Trạng thái cuối <code>REJECTED</code>; lịch sử được lưu bất biến trong <code>audit_log</code>.
        </div>`;
    } else if (status === "CLOSED") {
      actionHtml = `
        <div class="terminal-banner closed">
          <strong>Đã đóng case</strong> với chứng từ <code>${escapeHtml(item.closure_proof_ref || (latestClose && latestClose.closure_proof_ref) || "—")}</code>.
          Không thể chỉnh sửa quyết định; lịch sử đầy đủ nằm trong <code>audit_log</code>.
        </div>`;
    }

    return `
      <article class="approval-card status-${escapeHtml(statusClass)}${highlighted ? " highlight" : ""}" data-approval-id="${escapeHtml(id)}" data-order-id="${escapeHtml(item.order_id)}">
        <div class="card-top">
          <div>
            <div class="card-order-row">
              <span class="order-id">${escapeHtml(item.order_id)}</span>
              ${exceptionBadge(proposal.exception_code)}
              ${priorityBadge(proposal.priority)}
              ${statusBadge(status)}
              ${required === 2 ? `<span class="badge badge-two">Cần 2 người duyệt</span>` : `<span class="badge badge-neutral">Cần 1 người duyệt</span>`}
            </div>
            <div class="card-sub">
              <span>Proposal <code>${escapeHtml(item.proposal_id || "—")}</code></span>
              <span>Approval <code>${escapeHtml(id)}</code></span>
            </div>
          </div>
          <div class="card-amount">
            <span>Giá trị đề xuất / ảnh hưởng</span>
            <strong>${escapeHtml(amountAtStake)}</strong>
          </div>
        </div>
        <div class="card-body">
          ${proposalBlock}
          ${stepsHtml}
          <div class="inline-error hidden" id="card-error-${escapeHtml(id)}" role="alert"></div>
          ${actionHtml}
        </div>
      </article>`;
  }

  function renderApprovals() {
    const filtered = filterApprovals();
    byId("approvals-count").textContent = `${filtered.length} / ${state.approvals.length} đề xuất`;
    const list = byId("approvals-list");
    if (!state.approvals.length) {
      list.innerHTML = `
        <div class="empty-state">
          Chưa có đề xuất nào cho merchant này.<br>
          Hãy chọn một đơn trong <strong>Hàng đợi ngoại lệ</strong> bên phải và bấm <strong>+ Tạo đề xuất</strong>.
        </div>`;
      return;
    }
    if (!filtered.length) {
      list.innerHTML = `<div class="empty-state">Không có đề xuất khớp bộ lọc hiện tại. Hãy đổi trạng thái hoặc xoá ô tìm kiếm.</div>`;
      return;
    }
    list.innerHTML = filtered.map((item) => renderApprovalCard(item)).join("");
  }

  /* ===== Exception queue ===== */
  function renderQueue() {
    const queue = state.queue || [];
    byId("queue-caption").textContent = `${queue.length} đơn ngoại lệ`;
    const container = byId("queue-list");
    if (!queue.length) {
      container.innerHTML = `<div class="empty-state">Không có đơn ngoại lệ nào trong hàng đợi của merchant này.</div>`;
      return;
    }
    container.innerHTML = queue
      .map((q) => {
        const existing = state.approvals.find((a) => a.order_id === q.order_id);
        const busy = state.busyOrders.has(q.order_id);
        let actionHtml;
        if (existing) {
          actionHtml = `<span class="badge badge-status-${escapeHtml(existing.status)}">Đã có đề xuất · ${escapeHtml(STATUS_SHORT[existing.status] || existing.status)}</span>`;
        } else {
          actionHtml = `<button class="btn btn-primary btn-small" type="button" data-investigate-order="${escapeHtml(q.order_id)}" ${busy ? "disabled" : ""}>${busy ? "Đang phân tích…" : "+ Tạo đề xuất"}</button>`;
        }
        return `
          <div class="queue-card" data-order-id="${escapeHtml(q.order_id)}">
            <div class="queue-top">
              <span class="queue-order">${escapeHtml(q.order_id)}</span>
              ${priorityBadge(q.priority)}
            </div>
            <div class="queue-meta">
              <span>${exceptionBadge(q.exception_code)}</span>
              <span>${escapeHtml(q.channel)} · ${escapeHtml(q.provider_name)}</span>
              <span>Payout kỳ vọng: <strong>${escapeHtml(fmtDate(q.expected_payout_date))}</strong></span>
              ${Number(q.overdue_days) > 0 ? `<span>Quá hạn: <strong>${escapeHtml(q.overdue_days)} ngày</strong></span>` : ""}
              ${q.requires_two_approvers ? `<span class="badge badge-two">Cần 2 người duyệt</span>` : ""}
            </div>
            <div class="queue-bottom">
              <span class="queue-exposure ${exposureClass(q.open_exposure_vnd)}">Exposure: ${escapeHtml(fmtSignedVnd(q.open_exposure_vnd))}</span>
              ${actionHtml}
            </div>
          </div>`;
      })
      .join("");
  }

  /* ===== Audit log ===== */
  function findApproval(approvalId) {
    return state.approvals.find((item) => item.approval_id === approvalId) || null;
  }

  function deriveSlot(approvalId, action, payload) {
    if (payload.approver_slot) return payload.approver_slot;
    const approval = approvalId ? findApproval(approvalId) : null;
    const required = Number(payload.required_approvers || (approval && approval.required_approvers) || 2);
    if (action === "approval_created") return "created";
    if (action === "approval_rejected") return "reject";
    if (action === "approval_closed") return "close";
    if (action === "approval_first_approved") return `1/${required}`;
    if (action === "approval_approved") return required === 1 ? "1/1" : "2/2";
    return "created";
  }

  function slotLabel(slot) {
    if (!slot || slot === "created") return "Khởi tạo";
    if (slot === "reject") return "Từ chối";
    if (slot === "close") return "Đóng case";
    const match = String(slot).match(/^(\d+)\/(\d+)$/);
    if (match) return `Cấp ${match[1]}/${match[2]}`;
    return String(slot);
  }

  function deriveDecision(event) {
    const payload = event.payload || {};
    const action = event.action || "";
    const approvalId = payload.approval_id || "";
    const approval = approvalId ? findApproval(approvalId) : null;

    let decision = payload.decision;
    if (!decision) {
      if (action === "approval_rejected") decision = "reject";
      else if (action === "approval_closed") decision = "close";
      else if (action === "approval_created") decision = "created";
      else if (action === "approval_first_approved" || action === "approval_approved") decision = "approve";
      else decision = action;
    }

    let comment = payload.comment;
    if (comment === undefined || comment === null) comment = payload.note ?? "";
    if (!comment && payload.closure_proof_ref) comment = payload.closure_proof_ref;

    const slot = deriveSlot(approvalId, action, payload);
    return {
      eventId: event.event_id,
      action,
      approvalId,
      proposalId: payload.proposal_id || (approval && approval.proposal_id) || "",
      orderId: event.order_id || (approval && approval.order_id) || "",
      actorId: payload.actor_id || event.actor || "",
      decision,
      slot,
      slotLabel: slotLabel(slot),
      comment: comment || "",
      timestamp: payload.timestamp || event.created_at || "",
      status: payload.status || "",
      closureProofRef: payload.closure_proof_ref || "",
    };
  }

  function describeEventPayload(event) {
    const p = event.payload || {};
    const action = event.action || "";
    if (action.startsWith("approval_")) {
      const parts = [];
      if (p.decision) parts.push(`decision=${p.decision}`);
      if (p.approver_slot) parts.push(`cấp=${p.approver_slot}`);
      if (p.status) parts.push(`status=${p.status}`);
      if (p.comment) parts.push(`ghi chú: ${p.comment}`);
      if (p.closure_proof_ref) parts.push(`proof_ref=${p.closure_proof_ref}`);
      return parts.join(" · ") || "—";
    }
    if (action === "order_investigated") {
      return [
        p.exception_code,
        p.priority,
        p.amount_at_stake_vnd !== undefined ? fmtVnd(p.amount_at_stake_vnd) : null,
        p.approval_id,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (action === "file_ingested") {
      return [p.filename, p.ingested_count !== undefined ? `${p.ingested_count} đơn` : null]
        .filter(Boolean)
        .join(" · ");
    }
    if (action.startsWith("consent_")) {
      return [p.scope, p.granted ? "granted" : "revoked"].filter(Boolean).join(" · ");
    }
    const keys = Object.keys(p).slice(0, 4);
    return keys.length
      ? keys
          .map((key) => `${key}=${typeof p[key] === "object" ? JSON.stringify(p[key]) : p[key]}`)
          .join(" · ")
      : "—";
  }

  function truncate(text, maxLength) {
    const s = String(text ?? "");
    return s.length > maxLength ? `${s.slice(0, maxLength - 1)}…` : s;
  }

  function renderDecisionTimeCell(timestamp) {
    const parts = fmtDateTimeParts(timestamp);
    return `<td class="time-cell">${escapeHtml(parts.date)}${parts.time ? `<small>${escapeHtml(parts.time)}</small>` : ""}</td>`;
  }

  function applyAuditTab() {
    const showDecisions = state.auditTab !== "events";
    byId("tab-decisions").classList.toggle("active", showDecisions);
    byId("tab-decisions").setAttribute("aria-selected", String(showDecisions));
    byId("tab-events").classList.toggle("active", !showDecisions);
    byId("tab-events").setAttribute("aria-selected", String(!showDecisions));
    byId("decisions-wrap").classList.toggle("hidden", !showDecisions);
    byId("events-wrap").classList.toggle("hidden", showDecisions);
  }

  function renderAudit() {
    const events = (state.auditEvents || []).slice().sort((a, b) => timeValue(b.created_at) - timeValue(a.created_at));
    const decisions = events
      .filter((event) => DECISION_ACTION_SET.has(event.action))
      .map((event) => deriveDecision(event))
      .sort((a, b) => timeValue(b.timestamp) - timeValue(a.timestamp));

    byId("decisions-count").textContent = String(decisions.length);
    byId("events-count").textContent = String(events.length);

    const decisionsBody = byId("decisions-table-body");
    if (!decisions.length) {
      decisionsBody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">Chưa có quyết định nào. Hãy Approve hoặc Reject một đề xuất để ghi nhận vào audit log bất biến.</div>
          </td>
        </tr>`;
    } else {
      decisionsBody.innerHTML = decisions
        .map((d) => {
          const decisionClass = DECISION_CLASSES[d.decision] || "created";
          const decisionLabel = DECISION_LABELS[d.decision] || d.decision;
          let commentText = d.comment || "—";
          if (d.decision === "close" && d.comment) {
            commentText = `Chứng từ: ${d.comment}`;
          }
          const commentHtml = d.comment
            ? `<td class="comment-cell">${escapeHtml(commentText)}</td>`
            : `<td class="comment-cell empty">—</td>`;
          const statusAfter = d.status
            ? `<span class="status-after">→ ${escapeHtml(STATUS_SHORT[d.status] || d.status)}</span>`
            : "";
          return `
            <tr>
              ${renderDecisionTimeCell(d.timestamp)}
              <td>
                <div class="mono">${escapeHtml(d.proposalId || "—")}<small>${escapeHtml(d.approvalId || "")}</small></div>
              </td>
              <td><span class="mono">${escapeHtml(d.orderId || "—")}</span></td>
              <td><strong>${escapeHtml(d.actorId || "—")}</strong></td>
              <td><span class="badge badge-neutral">${escapeHtml(d.slotLabel)}</span></td>
              <td>
                <span class="badge badge-decision-${decisionClass}">${escapeHtml(decisionLabel)}</span>
                ${statusAfter}
              </td>
              ${commentHtml}
            </tr>`;
        })
        .join("");
    }

    const eventsBody = byId("events-table-body");
    if (!events.length) {
      eventsBody.innerHTML = `
        <tr>
          <td colspan="6">
            <div class="empty-state">Audit log chưa có sự kiện nào cho merchant này.</div>
          </td>
        </tr>`;
    } else {
      eventsBody.innerHTML = events
        .map((event) => {
          const payload = event.payload || {};
          const action = event.action || "";
          const actionClass = EVENT_ACTION_CLASSES[action] || "created";
          const actionLabel = EVENT_ACTION_LABELS[action] || action;
          const sources = Array.isArray(event.source_record_ids) ? event.source_record_ids : [];
          const detail = truncate(describeEventPayload(event), 240);
          // Include any event-level actor_id hint when payload lacks it.
          const actor = payload.actor_id || event.actor || "system";
          const parts = fmtDateTimeParts(event.created_at);
          return `
            <tr>
              <td class="time-cell">${escapeHtml(parts.date)}${parts.time ? `<small>${escapeHtml(parts.time)}</small>` : ""}</td>
              <td>
                <span class="badge badge-decision-${actionClass}">${escapeHtml(actionLabel)}</span>
                <span class="status-after">${escapeHtml(action)}</span>
              </td>
              <td><span class="mono">${escapeHtml(event.order_id || "—")}</span></td>
              <td>
                <strong>${escapeHtml(actor)}</strong>
                ${payload.status ? `<span class="status-after">status=${escapeHtml(payload.status)}</span>` : ""}
              </td>
              <td class="source-cell">${sources.length ? sources.map((sid) => `<span class="chip">${escapeHtml(sid)}</span>`).join("") : "—"}</td>
              <td class="payload-detail">${escapeHtml(detail)}</td>
            </tr>`;
        })
        .join("");
    }

    applyAuditTab();
  }

  /* ===== Inline error helpers ===== */
  function showCardError(approvalId, message) {
    const el = document.getElementById(`card-error-${approvalId}`);
    if (el) {
      el.textContent = message;
      el.classList.remove("hidden");
    }
  }

  function clearCardError(approvalId) {
    const el = document.getElementById(`card-error-${approvalId}`);
    if (el) {
      el.textContent = "";
      el.classList.add("hidden");
    }
  }

  function setCardButtonsDisabled(approvalId, disabled, activeButton, busyText) {
    const card = document.querySelector(`[data-approval-id="${cssEscape(approvalId)}"]`);
    if (!card) return;
    card.querySelectorAll("button[data-action]").forEach((btn) => {
      btn.disabled = disabled;
    });
    if (disabled && activeButton && busyText) {
      activeButton.dataset.originalText = activeButton.textContent;
      activeButton.textContent = busyText;
    } else if (!disabled && activeButton && activeButton.dataset.originalText) {
      activeButton.textContent = activeButton.dataset.originalText;
    }
  }

  function applyApprovalUpdate(caseItem, updated) {
    Object.assign(caseItem, {
      approver_1: updated.approver_1,
      approver_1_at: updated.approver_1_at,
      approver_2: updated.approver_2,
      approver_2_at: updated.approver_2_at,
      status: updated.status,
      closure_proof_ref: updated.closure_proof_ref,
      can_approve: updated.status === "PENDING" || updated.status === "AWAITING_SECOND_APPROVER",
      can_close: updated.status === "APPROVED",
    });
  }

  /* ===== Actions ===== */
  async function handleDecisionClick(button) {
    const action = button.dataset.action;
    const approvalId = button.dataset.approvalId;
    if (!approvalId || (action !== "approve" && action !== "reject")) return;
    const caseItem = findApproval(approvalId);
    if (!caseItem) return;

    const officerInput = byId("officer-name");
    const officerWrap = officerInput.closest(".identity-wrap");
    const approverName = officerInput.value.trim();
    if (approverName.length < 2) {
      if (officerWrap) officerWrap.classList.add("input-error");
      officerInput.focus();
      showToast("Vui lòng nhập tên người duyệt (tối thiểu 2 ký tự) ở thanh trên cùng.", "error");
      return;
    }

    const waitingSecond = caseItem.status === "AWAITING_SECOND_APPROVER" && Boolean(caseItem.approver_1 && !caseItem.approver_2);
    if (
      action === "approve" &&
      waitingSecond &&
      caseItem.approver_1.trim().toLowerCase() === approverName.toLowerCase()
    ) {
      showCardError(
        approvalId,
        `Người duyệt cấp 2 phải khác người duyệt cấp 1 (${caseItem.approver_1}). Vui lòng nhập tên người duyệt khác.`
      );
      showToast("Người duyệt cấp 2 phải khác tên người duyệt cấp 1.", "error");
      return;
    }

    const noteEl = document.getElementById(`note-${approvalId}`);
    const note = noteEl ? noteEl.value.trim() : "";
    if (action === "reject" && !note) {
      if (noteEl) {
        noteEl.classList.add("input-error");
        noteEl.focus();
      }
      showCardError(approvalId, "Reject bắt buộc phải nhập ghi chú lý do để lưu vào audit_log.");
      showToast("Vui lòng nhập lý do từ chối.", "error");
      return;
    }

    clearCardError(approvalId);
    state.busyApprovalIds.add(approvalId);
    setCardButtonsDisabled(approvalId, true, button, action === "reject" ? "Đang từ chối…" : "Đang duyệt…");

    try {
      const data = await apiFetch(
        `/merchants/${encodeURIComponent(state.merchantId)}/approvals/${encodeURIComponent(approvalId)}/approve`,
        {
          method: "POST",
          body: JSON.stringify({ approver_name: approverName, decision: action, note }),
        }
      );
      const updated = data.approval;
      applyApprovalUpdate(caseItem, updated);

      const nowIso = new Date().toISOString();
      const slot =
        action === "reject"
          ? "reject"
          : Number(updated.required_approvers) === 1
            ? "1/1"
            : updated.approver_2
              ? "2/2"
              : "1/2";
      const eventAction =
        action === "reject"
          ? "approval_rejected"
          : updated.status === "APPROVED"
            ? "approval_approved"
            : "approval_first_approved";
      const decisionEntry = {
        event_id: `TEMP-DEC-${Date.now()}`,
        approval_id: approvalId,
        proposal_id: caseItem.proposal_id,
        order_id: caseItem.order_id,
        action: eventAction,
        actor_id: approverName,
        decision: action,
        approver_slot: slot,
        comment: note,
        timestamp: nowIso,
        status: updated.status,
        closure_proof_ref: null,
        _optimistic: true,
      };
      caseItem.decision_history = [decisionEntry, ...(caseItem.decision_history || [])];
      caseItem.latest_decision = decisionEntry;
      state.auditEvents = [
        {
          event_id: `TEMP-EVT-${Date.now()}`,
          merchant_id: state.merchantId,
          order_id: caseItem.order_id,
          actor: approverName,
          action: eventAction,
          rule_version: null,
          source_record_ids: [caseItem.order_id, approvalId],
          payload: {
            approval_id: approvalId,
            proposal_id: caseItem.proposal_id,
            status: updated.status,
            approver_1: updated.approver_1,
            approver_2: updated.approver_2,
            note,
            actor_id: approverName,
            decision: action,
            comment: note,
            approver_slot: slot,
            timestamp: nowIso,
            required_approvers: updated.required_approvers,
          },
          created_at: nowIso,
          _optimistic: true,
        },
        ...state.auditEvents,
      ];
      state.busyApprovalIds.delete(approvalId);
      renderContent();

      if (action === "reject") {
        showToast(`Đã từ chối ${caseItem.order_id} — lý do đã được ghi vào audit_log.`, "error");
      } else if (updated.status === "APPROVED") {
        showToast(`Đã duyệt hoàn tất ${caseItem.order_id} — trạng thái APPROVED, chờ đóng case.`, "success");
      } else {
        showToast(`Đã ghi nhận Approve cấp 1 cho ${caseItem.order_id} — chờ người duyệt 2 khác tên.`, "success");
      }
      await refreshData({ background: true });
    } catch (error) {
      state.busyApprovalIds.delete(approvalId);
      renderApprovals();
      showCardError(approvalId, error.message);
      showToast(`Không ghi nhận được quyết định: ${error.message}`, "error");
      if (/already|terminal|state/i.test(error.message)) {
        refreshData({ background: true });
      }
    }
  }

  async function handleCloseClick(button) {
    const approvalId = button.dataset.approvalId;
    if (!approvalId) return;
    const caseItem = findApproval(approvalId);
    if (!caseItem) return;

    const officerInput = byId("officer-name");
    const actor = officerInput.value.trim();
    if (actor.length < 2) {
      const wrap = officerInput.closest(".identity-wrap");
      if (wrap) wrap.classList.add("input-error");
      officerInput.focus();
      showToast("Vui lòng nhập tên người đóng case (Officer) ở thanh trên cùng.", "error");
      return;
    }

    const proofEl = document.getElementById(`proof-${approvalId}`);
    const proofRef = proofEl ? proofEl.value.trim() : "";
    if (!proofRef) {
      if (proofEl) {
        proofEl.classList.add("input-error");
        proofEl.focus();
      }
      showCardError(approvalId, "Closure only with proof: cần nhập mã chứng từ (proof_ref) để đóng case.");
      showToast("Vui lòng nhập mã chứng từ proof_ref trước khi đóng case.", "error");
      return;
    }

    clearCardError(approvalId);
    state.busyApprovalIds.add(approvalId);
    setCardButtonsDisabled(approvalId, true, button, "Đang đóng case…");

    try {
      const data = await apiFetch(
        `/merchants/${encodeURIComponent(state.merchantId)}/approvals/${encodeURIComponent(approvalId)}/close`,
        {
          method: "POST",
          body: JSON.stringify({ proof_ref: proofRef, actor }),
        }
      );
      const updated = data.approval;
      applyApprovalUpdate(caseItem, updated);

      const nowIso = new Date().toISOString();
      const decisionEntry = {
        event_id: `TEMP-DEC-${Date.now()}`,
        approval_id: approvalId,
        proposal_id: caseItem.proposal_id,
        order_id: caseItem.order_id,
        action: "approval_closed",
        actor_id: actor,
        decision: "close",
        approver_slot: "close",
        comment: proofRef,
        timestamp: nowIso,
        status: updated.status,
        closure_proof_ref: proofRef,
        _optimistic: true,
      };
      caseItem.decision_history = [decisionEntry, ...(caseItem.decision_history || [])];
      caseItem.latest_decision = decisionEntry;
      state.auditEvents = [
        {
          event_id: `TEMP-EVT-${Date.now()}`,
          merchant_id: state.merchantId,
          order_id: caseItem.order_id,
          actor,
          action: "approval_closed",
          rule_version: null,
          source_record_ids: [caseItem.order_id, approvalId],
          payload: {
            approval_id: approvalId,
            proposal_id: caseItem.proposal_id,
            status: updated.status,
            closure_proof_ref: proofRef,
            actor_id: actor,
            decision: "close",
            comment: proofRef,
            approver_slot: "close",
            timestamp: nowIso,
          },
          created_at: nowIso,
          _optimistic: true,
        },
        ...state.auditEvents,
      ];
      state.busyApprovalIds.delete(approvalId);
      renderContent();
      showToast(`Đã đóng case ${caseItem.order_id} với chứng từ ${proofRef}.`, "success");
      await refreshData({ background: true });
    } catch (error) {
      state.busyApprovalIds.delete(approvalId);
      renderApprovals();
      showCardError(approvalId, error.message);
      showToast(`Không đóng được case: ${error.message}`, "error");
      if (/already|terminal|state|approved/i.test(error.message)) {
        refreshData({ background: true });
      }
    }
  }

  async function handleInvestigateClick(button) {
    const orderId = button.dataset.investigateOrder;
    if (!orderId || state.busyOrders.has(orderId)) return;
    state.busyOrders.add(orderId);
    button.disabled = true;
    button.textContent = "Đang phân tích…";
    try {
      const data = await apiFetch(
        `/merchants/${encodeURIComponent(state.merchantId)}/orders/${encodeURIComponent(orderId)}/investigate`,
        {
          method: "POST",
          body: JSON.stringify({ use_llm: false }),
        }
      );
      const newApprovalId = data.approval && data.approval.approval_id;
      state.busyOrders.delete(orderId);
      if (newApprovalId) {
        state.highlightedApprovalId = newApprovalId;
        state.scrollToApprovalId = newApprovalId;
      }
      const proposalLabel = data.proposal && data.proposal.proposal_id ? ` (${data.proposal.proposal_id})` : "";
      showToast(`Đã tạo đề xuất cho ${orderId}${proposalLabel} — trạng thái PENDING.`, "success");
      await refreshData({ background: true });
    } catch (error) {
      state.busyOrders.delete(orderId);
      renderQueue();
      showToast(`Không tạo được đề xuất cho ${orderId}: ${error.message}`, "error");
    }
  }

  /* ===== Events wiring ===== */
  function wireEvents() {
    byId("merchant-select").addEventListener("change", (event) => {
      state.merchantId = event.target.value;
      state.highlightedApprovalId = null;
      state.scrollToApprovalId = null;
      state.search = "";
      state.filterStatus = "all";
      byId("search-input").value = "";
      byId("status-filter").value = "all";
      refreshData({ initial: true });
    });

    byId("refresh-btn").addEventListener("click", () => refreshData({ background: false }));

    const officerInput = byId("officer-name");
    officerInput.value = state.officerName;
    officerInput.addEventListener("input", (event) => {
      state.officerName = event.target.value.trim();
      writeOfficerName(state.officerName);
      const wrap = officerInput.closest(".identity-wrap");
      if (wrap) wrap.classList.remove("input-error");
      document.querySelectorAll(".officer-current").forEach((el) => {
        el.textContent = state.officerName || "chưa nhập ở thanh trên";
      });
      renderHeroPills();
    });

    byId("status-filter").addEventListener("change", (event) => {
      state.filterStatus = event.target.value;
      renderApprovals();
    });

    byId("search-input").addEventListener("input", (event) => {
      state.search = event.target.value;
      renderApprovals();
    });

    byId("approvals-list").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "approve" || action === "reject") {
        handleDecisionClick(button);
      } else if (action === "close") {
        handleCloseClick(button);
      }
    });

    byId("approvals-list").addEventListener("input", (event) => {
      if (event.target && (event.target.dataset.noteFor || event.target.dataset.proofFor)) {
        event.target.classList.remove("input-error");
      }
    });

    byId("queue-list").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-investigate-order]");
      if (button) handleInvestigateClick(button);
    });

    document.querySelectorAll("[data-audit-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        state.auditTab = button.dataset.auditTab === "events" ? "events" : "decisions";
        applyAuditTab();
      });
    });
  }

  async function init() {
    wireEvents();
    await loadMerchants();
    await refreshData({ initial: true });
  }

  document.addEventListener("DOMContentLoaded", init);
})();

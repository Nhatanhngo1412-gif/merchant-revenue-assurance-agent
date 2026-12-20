import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Lock,
  Play,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { DragEvent, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAgentConfig } from "../../../providers/AgentConfigProvider";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { useWorkbench } from "../../../providers/WorkbenchProvider";
import { parseSpreadsheetPreview } from "../../../shared/files/spreadsheetPreview";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { CustomSelect, SelectOption } from "../../../shared/ui/CustomSelect";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { useAgentSpec } from "../../agent-settings/hooks";
import { getSampleXlsxUrl } from "../../ingest/api";
import {
  useClearUploadedOrdersMutation,
  useUploadBatchMutation,
  useUploadBtcBundleMutation,
} from "../../ingest/hooks";
import { InvestigationDrawer } from "../../investigation/components/InvestigationDrawer";
import { useInvestigateOrderMutation } from "../../investigation/hooks";
import { useMerchantWorkspace } from "../hooks";
import { LedgerOrderRow } from "../types";

const CHANNEL_LABEL_VI: Record<string, string> = {
  cod: "Giao hàng thu hộ",
  card: "Quẹt thẻ POS / Web",
  pos: "Quẹt thẻ POS / Web",
  ewallet: "Ví điện tử & QR cổng",
  vietqr: "Chuyển khoản VietQR",
  qr: "Chuyển khoản VietQR",
  marketplace: "Sàn thương mại điện tử",
  shopee: "Sàn thương mại điện tử",
  cash: "Tiền mặt tại quầy",
};

const TOOL_LABEL_VI: Record<string, string> = {
  tool_get_order: "Xem hồ sơ đơn hàng",
  tool_get_contract: "Tra biểu phí hợp đồng",
  tool_get_payments: "Kiểm tra giao dịch thanh toán",
  tool_get_settlements: "Đọc bảng kê chuyển tiền",
  tool_get_carrier_cod: "Đối chiếu vận đơn giao hàng",
  tool_get_bank_txns: "Soát sao kê ngân hàng",
  tool_get_gl_entries: "Kiểm tra sổ sách kế toán",
  tool_get_reconciliation_verdict: "Lấy kết quả chênh lệch đã tính",
};

const SHORT_GOLDEN_VI: Record<string, string> = {
  "ORD-00047": "Trễ tiền thu hộ",
  "ORD-00373": "Thu trùng tiền khách",
  "ORD-02186": "Sau 17h · Đang chờ",
  "ORD-01267": "Bị trừ vượt phí",
  "ORD-00315": "Lệch sổ kế toán",
};

const BTC_RECOGNIZED_CSVS = new Set([
  "merchants.csv",
  "sales_orders.csv",
  "order_lines.csv",
  "payments.csv",
  "refunds.csv",
  "cod_shipments.csv",
  "settlements.csv",
  "settlement_lines.csv",
  "bank_accounts.csv",
  "bank_statement.csv",
  "ar_subledger.csv",
  "gl_journal.csv",
  "cash_drawer_daily.csv",
  "ops_tickets.csv",
  "merchant_provider_contracts.csv",
  "root_causes.csv",
  "sla_policies.csv",
  "chart_of_accounts.csv",
]);

const BTC_BOOK_GROUPS: Array<{ title: string; files: string[] }> = [
  { title: "1. Sổ bán hàng", files: ["sales_orders.csv", "merchants.csv", "order_lines.csv"] },
  {
    title: "2. Thu tiền & Giao hàng",
    files: ["payments.csv", "cod_shipments.csv", "refunds.csv", "cash_drawer_daily.csv"],
  },
  { title: "3. Đợt chuyển tiền gộp", files: ["settlements.csv", "settlement_lines.csv"] },
  { title: "4. Sao kê ngân hàng", files: ["bank_statement.csv", "bank_accounts.csv"] },
  {
    title: "5. Sổ kế toán & Hợp đồng",
    files: ["ar_subledger.csv", "gl_journal.csv", "merchant_provider_contracts.csv", "root_causes.csv"],
  },
];

function baseFileName(name: string): string {
  return name.replace(/\\/g, "/").split("/").pop()?.trim() || name;
}

export function GuidedExcelWorkbench() {
  const { locale, t } = useI18n();
  const { session, switchMerchant, switchRole } = useSession();
  const { llmConfig, isLiveConfigured } = useAgentConfig();
  const agentSpecQuery = useAgentSpec();
  const serverHasKey = Boolean(agentSpecQuery.data?.model_parameters?.has_api_key);
  const effectiveLive = isLiveConfigured || serverHasKey;
  const activeModelName = isLiveConfigured
    ? llmConfig.model
    : String(agentSpecQuery.data?.model_parameters?.active_model || llmConfig.model);
  const canUpload = session.role === "merchant_accountant" || session.role === "merchant_owner";

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const aiPanelRef = useRef<HTMLElement | null>(null);

  const uploadSingleMutation = useUploadBatchMutation(session.merchantId);
  const uploadBundleMutation = useUploadBtcBundleMutation(session.merchantId);
  const clearUploadedMutation = useClearUploadedOrdersMutation(session.merchantId);
  const investigateMutation = useInvestigateOrderMutation(session.merchantId);

  const [isDragging, setIsDragging] = useState(false);

  // Persisted across sidebar tabs (and same-tab refresh) via WorkbenchProvider
  const {
    selectedFile,
    setSelectedFile,
    singlePreview,
    setSinglePreview,
    singleResult,
    setSingleResult,
    btcDraft,
    setBtcDraft,
    btcResult,
    setBtcResult,
    query,
    setQuery,
    priority,
    setPriority,
    channelGroup,
    setChannelGroup,
    onlyExceptions,
    setOnlyExceptions,
    bottomTab,
    setBottomTab,
    activeOrderId,
    setActiveOrderId,
    investigation,
    setInvestigation,
    createdApproval,
    setCreatedApproval,
    expandedTraceStep,
    setExpandedTraceStep,
    resetWorkbenchState,
  } = useWorkbench();

  const [copiedClaim, setCopiedClaim] = useState(false);
  const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live filtered query once BTC dataset bundle has been compiled in Step 2
  const liveWorkspaceQuery = useMerchantWorkspace(session.merchantId, {
    onlyExceptions,
    priority: priority || undefined,
    channelGroup: channelGroup || undefined,
    query: query || undefined,
  });

  const activeBtcWorkspace = useMemo(() => {
    if (!btcResult) return null;
    if (liveWorkspaceQuery.data && liveWorkspaceQuery.data.merchant.merchant_id === session.merchantId) {
      return liveWorkspaceQuery.data;
    }
    if (btcResult.workspace.merchant.merchant_id === session.merchantId) {
      return btcResult.workspace;
    }
    return liveWorkspaceQuery.data ?? btcResult.workspace;
  }, [btcResult, liveWorkspaceQuery.data, session.merchantId]);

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
      { value: "cod", label: "Giao hàng thu hộ" },
      { value: "vietqr_transfer", label: "VietQR & Chuyển khoản" },
      { value: "card", label: "Thẻ POS / Web" },
      { value: "ewallet", label: "Ví điện tử" },
      { value: "marketplace", label: "Sàn TMĐT" },
      { value: "cash", label: "Tiền mặt" },
    ],
    [t],
  );

  const hasStep1 = Boolean(singlePreview || btcDraft);
  const hasStep2 = Boolean(singleResult || btcResult);

  const currentStage = useMemo<1 | 2 | 3 | 4>(() => {
    if (createdApproval) return 4;
    if (investigation) return 3;
    if (hasStep2) return 2;
    return 1;
  }, [createdApproval, hasStep2, investigation]);

  const displayedOrders: LedgerOrderRow[] = useMemo(() => {
    if (btcResult && activeBtcWorkspace) return activeBtcWorkspace.orders;
    if (singleResult) return singleResult.orders;
    return [];
  }, [activeBtcWorkspace, btcResult, singleResult]);

  const metrics = useMemo(() => {
    if (btcResult && activeBtcWorkspace) {
      return {
        totalOrders: activeBtcWorkspace.kpis.total_orders,
        expectedNet: activeBtcWorkspace.kpis.expected_net_vnd,
        actualReceived: activeBtcWorkspace.kpis.actual_received_vnd,
        exposureAbs: activeBtcWorkspace.kpis.open_exposure_abs_vnd,
        exceptions: activeBtcWorkspace.kpis.exception_orders,
        cleanOrWait: activeBtcWorkspace.kpis.matched_orders,
      };
    }
    if (singleResult) {
      let expectedNet = 0;
      let actualReceived = 0;
      for (const o of singleResult.orders) {
        expectedNet += o.contractual_net_vnd;
        actualReceived += o.actual_received_vnd;
      }
      return {
        totalOrders: singleResult.ingested_count,
        expectedNet,
        actualReceived,
        exposureAbs: singleResult.total_exposure_vnd,
        exceptions: singleResult.exception_count,
        cleanOrWait: singleResult.clean_or_wait_count,
      };
    }
    return {
      totalOrders: singlePreview ? singlePreview.rows.length : 0,
      expectedNet: 0,
      actualReceived: 0,
      exposureAbs: 0,
      exceptions: 0,
      cleanOrWait: 0,
    };
  }, [activeBtcWorkspace, btcResult, singlePreview, singleResult]);

  const handleResetToBlank = () => {
    const hadSingle = Boolean(singleResult);
    resetWorkbenchState();
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (folderInputRef.current) folderInputRef.current.value = "";
    if (hadSingle && canUpload) {
      clearUploadedMutation.mutate();
    }
  };

  const handleSelectIncomingFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setSingleResult(null);
    setBtcResult(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);
    setExpandedTraceStep(null);

    // Detect whether this is a BTC multi-file dataset folder / .sqlite OR a single quick Excel/CSV
    const btcMatched: File[] = [];
    let hasSqlite = false;
    let hasSalesOrders = false;

    for (const f of files) {
      const lower = baseFileName(f.name).toLowerCase();
      if (lower.endsWith(".sqlite") || lower.endsWith(".db")) {
        btcMatched.push(f);
        hasSqlite = true;
      } else if (BTC_RECOGNIZED_CSVS.has(lower)) {
        btcMatched.push(f);
        if (lower === "sales_orders.csv") hasSalesOrders = true;
      }
    }

    const treatAsBtcBundle =
      hasSqlite || (btcMatched.length >= 2 && hasSalesOrders) || (files.length > 1 && btcMatched.length > 0);

    if (treatAsBtcBundle) {
      setSelectedFile(null);
      setSinglePreview(null);
      if (!hasSqlite && !hasSalesOrders) {
        setBtcDraft(null);
        setErrorMsg(
          "Thư mục vừa chọn chưa thấy file sales_orders.csv hoặc revenue_assurance.sqlite. Bạn chọn đúng thư mục dữ liệu BTC nhé.",
        );
        return;
      }
      const uploadFiles =
        hasSalesOrders && hasSqlite
          ? btcMatched.filter((f) => {
              const lower = baseFileName(f.name).toLowerCase();
              return !lower.endsWith(".sqlite") && !lower.endsWith(".db");
            })
          : btcMatched;
      const totalBytes = uploadFiles.reduce((acc, f) => acc + f.size, 0);
      setBtcDraft({
        files: uploadFiles,
        fileNames: Array.from(new Set(btcMatched.map((f) => baseFileName(f.name)))).sort(),
        hasSqlite,
        hasSalesOrders,
        totalKb: Math.max(1, Math.round(totalBytes / 1024)),
      });
      return;
    }

    // Single quick Excel / CSV file
    const single = files[0];
    setBtcDraft(null);
    setSelectedFile(single);
    try {
      const parsed = await parseSpreadsheetPreview(single);
      if (parsed.rows.length === 0) {
        setSinglePreview(null);
        setErrorMsg("File vừa chọn chưa có dòng đơn hàng nào. Bạn kiểm tra lại dòng tiêu đề nhé.");
        return;
      }
      setSinglePreview(parsed);
    } catch (err) {
      setSinglePreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không đọc được file này. Hãy chọn thư mục dữ liệu BTC, file Excel (.xlsx) hoặc CSV.",
      );
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handleSelectIncomingFiles(e.dataTransfer.files);
  };

  const handleRunStep2 = async () => {
    setErrorMsg(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);

    if (btcDraft) {
      try {
        const res = await uploadBundleMutation.mutateAsync(btcDraft.files);
        setBtcResult(res);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError
            ? err.message
            : "Chưa ghép đối soát được bộ dữ liệu BTC. Kiểm tra lại kết nối máy chủ.",
        );
      }
      return;
    }

    if (selectedFile) {
      try {
        const res = await uploadSingleMutation.mutateAsync(selectedFile);
        setSingleResult(res);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError
            ? err.message
            : "Chưa tính đối soát được cho file này. Kiểm tra lại kết nối máy chủ.",
        );
      }
    }
  };

  const handleRunAgentOnOrder = async (
    orderId: string,
    targetMerchantId = session.merchantId,
    createProposal = false,
  ) => {
    setErrorMsg(null);
    if (targetMerchantId !== session.merchantId) {
      switchMerchant(targetMerchantId);
    }
    setActiveOrderId(orderId);
    if (!createProposal) {
      setCreatedApproval(null);
    }
    try {
      const res = await investigateMutation.mutateAsync({
        merchantId: targetMerchantId,
        orderId,
        createProposal,
      });
      setInvestigation(res.investigation);
      setExpandedTraceStep(null);
      if (createProposal && res.approval && typeof res.approval === "object") {
        const ap = res.approval as Record<string, unknown>;
        setCreatedApproval({
          approvalId: String(ap.approval_id ?? "APR-NEW"),
          orderId,
          status: String(ap.status ?? "PENDING"),
          requiredApprovers: Number(
            ap.required_approvers ?? (res.investigation.requires_two_approvers ? 2 : 1),
          ),
        });
      }
      window.setTimeout(() => {
        if (typeof aiPanelRef.current?.scrollIntoView === "function") {
          aiPanelRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }, 60);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Trợ lý AI chưa kiểm tra được đơn hàng này.",
      );
    }
  };

  const handleCopyClaim = async () => {
    if (!investigation?.claim_draft_vi) return;
    try {
      await navigator.clipboard.writeText(investigation.claim_draft_vi);
      setCopiedClaim(true);
      window.setTimeout(() => setCopiedClaim(false), 1800);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const isRunningStep2 = uploadSingleMutation.isPending || uploadBundleMutation.isPending;

  const stepsMeta = [
    {
      num: 1,
      title: "Tải bảng kê",
      desc: btcDraft
        ? `${btcDraft.fileNames.length} tệp BTC`
        : singlePreview
          ? `Đã đọc ${singlePreview.rows.length} đơn`
          : "Chưa có đơn hàng",
      done: hasStep2,
      active: currentStage === 1,
    },
    {
      num: 2,
      title: "Tính tiền & soát lệch",
      desc: hasStep2
        ? `${metrics.exceptions} đơn lệch · ${metrics.cleanOrWait} ổn định`
        : "Tính theo hợp đồng",
      done: Boolean(investigation || createdApproval),
      active: currentStage === 2,
    },
    {
      num: 3,
      title: "Trợ lý AI kiểm tra",
      desc: investigation
        ? `Đã xem ${investigation.readonly_tools_used} nguồn`
        : effectiveLive
          ? "Đã nối AI trực tiếp"
          : "Chế độ nội bộ",
      done: Boolean(createdApproval),
      active: currentStage === 3,
    },
    {
      num: 4,
      title: "Người duyệt & lưu sổ",
      desc: createdApproval ? `Phiếu ${createdApproval.approvalId}` : "Cần 1–2 người duyệt",
      done: Boolean(createdApproval),
      active: currentStage === 4,
    },
  ];

  const btcFileSet = useMemo(
    () => new Set((btcDraft?.fileNames ?? []).map((n) => n.toLowerCase())),
    [btcDraft],
  );

  return (
    <div className="guided-workbench">
      {/* 4-Step Progress Bar */}
      <ol className="guided-stepper" aria-label="4 bước kiểm tra tiền hàng cùng trợ lý AI">
        {stepsMeta.map((step) => (
          <li
            key={step.num}
            className={`guided-step${step.active ? " is-active" : ""}${step.done ? " is-done" : ""}`}
            aria-current={step.active ? "step" : undefined}
          >
            <span className="guided-step-num mono" aria-hidden="true">
              {step.done && !step.active ? <Check size={13} /> : step.num}
            </span>
            <div className="guided-step-copy">
              <strong className="guided-step-title">{step.title}</strong>
              <span className="guided-step-desc">{step.desc}</span>
            </div>
          </li>
        ))}
      </ol>

      {/* AI Connection Status Strip */}
      <div className="ai-slot-bar">
        <div className="ai-slot-info">
          <Bot size={15} color="var(--brand-primary)" style={{ flexShrink: 0 }} aria-hidden="true" />
          {effectiveLive ? (
            <span>
              <strong>Trợ lý AI đang kết nối trực tiếp</strong>{" "}
              <span className="mono" translate="no">
                ({activeModelName})
              </span>{" "}
              — chỉ mở hồ sơ đối chiếu, không tự tính hay sửa tiền.
            </span>
          ) : (
            <span>
              <strong>Trợ lý AI đang chạy chế độ nội bộ</strong> — chưa cần gắn khóa API, vẫn tra
              cứu đầy đủ chứng từ và sẵn sàng nối thêm API khi cần.
            </span>
          )}
        </div>
        <div className="ai-slot-actions">
          <Link to="/settings" className="btn btn-sm btn-has-icon">
            <Settings2 size={13} aria-hidden="true" />
            {effectiveLive ? "Cài đặt AI" : "Gắn khóa API sau"}
          </Link>
          {hasStep1 || hasStep2 ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-has-icon"
              onClick={handleResetToBlank}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Làm mới từ đầu
            </button>
          ) : null}
        </div>
      </div>

      {/* Live Session Summary Strip */}
      <section className="summary-strip" aria-label="Tóm tắt lô bảng kê đang kiểm tra">
        <div className="summary-cell">
          <div className="summary-label">Số đơn trong phiên</div>
          <div className="summary-value tabular">{metrics.totalOrders}</div>
          <div className="summary-meta">
            {btcResult
              ? `${metrics.exceptions} đơn lệch · Tổng gói ${btcResult.total_merchants} quán (${btcResult.total_orders} đơn)`
              : singleResult
                ? `${metrics.exceptions} đơn lệch · ${metrics.cleanOrWait} ổn định`
                : btcDraft
                  ? `Đã chọn ${btcDraft.fileNames.length} tệp BTC, chờ soát`
                  : singlePreview
                    ? "Mới đọc file, chưa đối soát"
                    : "Chưa tải bảng kê nào"}
          </div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Đáng ra nhận theo hợp đồng</div>
          <div className="summary-value mono">{formatVnd(metrics.expectedNet, locale)}</div>
          <div className="summary-meta">Tính bằng công thức cố định</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Thực nhận trên sao kê</div>
          <div className="summary-value mono">{formatVnd(metrics.actualReceived, locale)}</div>
          <div className="summary-meta">Tiền đã về tài khoản cửa hàng</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Tiền đang chênh lệch</div>
          <div
            className="summary-value mono"
            style={{
              color: metrics.exposureAbs > 0 ? "var(--prio-p0-fg)" : "var(--brand-primary)",
            }}
          >
            {formatVnd(metrics.exposureAbs, locale)}
          </div>
          <div className="summary-meta">
            {createdApproval
              ? `Đã lập phiếu ${createdApproval.approvalId}`
              : investigation
                ? `AI đã xem ${investigation.readonly_tools_used} nguồn chứng từ`
                : "Chọn thư mục BTC hoặc file Excel"}
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div className="banner error" role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {/* Hidden inputs: (1) BTC Folder picker, (2) Multi-file Excel/CSV/SQLite picker */}
      <input
        ref={folderInputRef}
        id="guided-btc-folder-input"
        type="file"
        className="sr-only"
        multiple
        webkitdirectory=""
        aria-label="Chọn cả thư mục dữ liệu BTC"
        onChange={(e) => void handleSelectIncomingFiles(e.target.files)}
      />

      <input
        ref={fileInputRef}
        id="guided-excel-input"
        type="file"
        className="sr-only"
        multiple
        accept=".xlsx,.xlsm,.csv,.sqlite,.db"
        aria-label="Chọn file bảng kê Excel, nhiều file CSV hoặc tệp SQLite"
        onChange={(e) => void handleSelectIncomingFiles(e.target.files)}
      />

      {/* STEP 0: CLEAN BLANK-SLATE UPLOAD ZONE */}
      {!hasStep1 && !hasStep2 ? (
        <section
          className={`guided-dropzone${isDragging ? " is-dragging" : ""}`}
          aria-label="Khu vực tải thư mục dữ liệu BTC hoặc bảng kê Excel"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div className="guided-dropzone-icon" aria-hidden="true">
            <FileSpreadsheet size={28} color="var(--brand-primary)" />
          </div>
          <div className="guided-dropzone-text">
            <h2 className="guided-dropzone-title">
              Chưa có đơn hàng nào — Tải thư mục dữ liệu BTC hoặc file Excel lên để bắt đầu
            </h2>
            <p className="guided-dropzone-sub">
              Chọn nguyên thư mục <strong>ai-merchant-revenue-assurance</strong> (gồm 13 bảng CSV &
              hợp đồng phí), hoặc kéo thả nhiều file CSV / 1 file Excel mẫu vào đây để xem rõ từng
              bước đối soát.
            </p>
          </div>

          <div className="guided-dropzone-actions">
            <button
              type="button"
              className="btn btn-primary btn-has-icon"
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderOpen size={14} aria-hidden="true" />
              Chọn thư mục dữ liệu BTC
            </button>

            <button
              type="button"
              className="btn btn-has-icon"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              Chọn file Excel / CSV / SQLite
            </button>

            <a className="btn btn-ghost btn-has-icon" href={getSampleXlsxUrl()} download>
              <Download size={14} aria-hidden="true" />
              Tải file Excel mẫu (.xlsx)
            </a>
          </div>
        </section>
      ) : null}

      {/* STEP 1A: MULTI-FILE BTC FOLDER PREVIEW (BEFORE STEP 2) */}
      {btcDraft && !btcResult ? (
        <section className="ledger-sheet" aria-label="Bước 1 — Các bảng dữ liệu BTC vừa chọn">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag">Bước 1 · Bộ dữ liệu BTC</span>
              <strong>{btcDraft.fileNames.length} tệp đã nhận diện</strong>
              <span className="meta-tag tabular">{btcDraft.totalKb.toLocaleString("vi-VN")} KB</span>
              {btcDraft.hasSqlite ? (
                <span className="meta-tag">Có tệp tổng hợp SQLite</span>
              ) : null}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => folderInputRef.current?.click()}
              >
                Chọn thư mục khác
              </button>
              <button
                type="button"
                className="btn btn-primary btn-has-icon"
                disabled={isRunningStep2}
                onClick={() => void handleRunStep2()}
              >
                <Play size={14} aria-hidden="true" />
                {isRunningStep2
                  ? "Đang ghép 13 bảng & soát hợp đồng…"
                  : "Bước 2: Ghép bảng & soát tiền theo hợp đồng"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>Vai trò hiện tại chỉ có quyền xem, chưa nạp bộ dữ liệu cho cửa hàng được.</span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => switchRole("merchant_accountant")}
              >
                Đổi sang Kế toán cửa hàng
              </button>
            </div>
          ) : null}

          <div className="guided-callout">
            <span>
              Hệ thống đã đọc danh sách các cuốn sổ từ thư mục bạn chọn (chưa tính tiền). Bấm nút
              xanh để tự động nối mã đơn, giao dịch, vận đơn thu hộ và sao kê ngân hàng theo đúng
              hợp đồng từng cửa hàng.
            </span>
          </div>

          <div className="btc-book-grid" style={{ padding: 14 }}>
            {BTC_BOOK_GROUPS.map((group) => {
              const matchedInGroup = group.files.filter((f) => btcFileSet.has(f));
              const ok = matchedInGroup.length > 0 || btcDraft.hasSqlite;
              return (
                <div key={group.title} className={`btc-book-card${ok ? " is-ready" : ""}`}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <strong style={{ fontSize: 12.5 }}>{group.title}</strong>
                    {ok ? (
                      <CheckCircle2 size={14} color="var(--brand-primary)" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 6 }}>
                    {group.files.map((fname) => {
                      const present = btcFileSet.has(fname) || btcDraft.hasSqlite;
                      return (
                        <span
                          key={fname}
                          className="mono"
                          title={fname}
                          style={{
                            fontSize: 11,
                            color: present ? "var(--fg-primary)" : "var(--fg-muted)",
                            opacity: present ? 1 : 0.6,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            display: "block",
                          }}
                          translate="no"
                        >
                          {present ? "✓ " : "· "}
                          {fname}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* STEP 1B: SINGLE EXCEL/CSV RAW PREVIEW (BEFORE STEP 2) */}
      {singlePreview && !singleResult ? (
        <section className="ledger-sheet" aria-label="Bước 1 — Dữ liệu vừa đọc từ bảng kê">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                Bước 1 · {singlePreview.fileType.toUpperCase()}
              </span>
              <strong>{singlePreview.filename}</strong>
              <span className="meta-tag tabular">{singlePreview.rows.length} đơn hàng</span>
              <span className="meta-tag">
                {singlePreview.totalPiiMasked > 0
                  ? `Đã ẩn ${singlePreview.totalPiiMasked} thông tin cá nhân`
                  : "Không lộ thông tin khách"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Chọn file khác
              </button>
              <button
                type="button"
                className="btn btn-primary btn-has-icon"
                disabled={isRunningStep2}
                onClick={() => void handleRunStep2()}
              >
                <Play size={14} aria-hidden="true" />
                {isRunningStep2
                  ? "Đang tính tiền & soát lệch…"
                  : "Bước 2: Soát tiền theo hợp đồng"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>Vai trò hiện tại chỉ có quyền xem, chưa tải bảng kê cho cửa hàng được.</span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => switchRole("merchant_accountant")}
              >
                Đổi sang Kế toán cửa hàng
              </button>
            </div>
          ) : null}

          <div className="guided-callout">
            <span>
              Bảng kê nhanh đã gộp sẵn cột giá trị đơn và tiền về sao kê để thử đối chiếu theo đúng
              hợp đồng cửa hàng{" "}
              <strong className="mono" translate="no">
                {session.merchantId}
              </strong>
              . Bấm nút xanh để lọc đơn lệch.
            </span>
          </div>

          <div className="table-scroll" role="region" aria-label="Bảng đơn hàng vừa đọc từ file" tabIndex={0}>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Kênh bán & Đối tác</th>
                  <th scope="col">Thời gian đặt</th>
                  <th scope="col" className="num">
                    Giá trị đơn
                  </th>
                  <th scope="col" className="num">
                    Tiền đã về
                  </th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {singlePreview.rows.map((row) => (
                  <tr key={`${row.rowIndex}-${row.orderId}`}>
                    <td className="mono" style={{ color: "var(--fg-muted)" }}>
                      {row.rowIndex}
                    </td>
                    <td className="mono" translate="no" style={{ fontWeight: 600 }}>
                      {row.orderId}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        <span style={{ fontWeight: 600 }}>
                          {row.provider} · {CHANNEL_LABEL_VI[row.channel] ?? row.channel.toUpperCase()}
                        </span>
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          {row.externalRef}
                        </span>
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {row.orderTimestamp}
                    </td>
                    <td className="num mono">{formatVnd(row.orderValueVnd, locale)}</td>
                    <td className="num mono">{formatVnd(row.actualReceivedVnd, locale)}</td>
                    <td>
                      <span className="meta-tag">Chưa đối soát</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* STEP 2: RECONCILED ORDERS TABLE (WORKS FOR BOTH BTC BUNDLE & SINGLE EXCEL) */}
      {hasStep2 ? (
        <section className="ledger-sheet" aria-label="Bước 2 — Kết quả tính tiền theo hợp đồng">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                Bước 2 · {btcResult ? btcResult.batch_id : singleResult?.batch_id}
              </span>
              <strong>
                {btcResult
                  ? `Bộ dữ liệu BTC (${btcResult.total_merchants} cửa hàng · ${btcResult.total_orders} đơn)`
                  : singleResult?.filename}
              </strong>
              <span className="meta-tag">Tính đúng biểu phí hợp đồng · Mốc chốt 17:00</span>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => folderInputRef.current?.click()}
              >
                Nạp thư mục khác
              </button>
            </div>
          </div>

          <div className="guided-callout">
            <span>
              Đã tính xong tiền đáng ra nhận theo hợp đồng thật, ngày nghỉ lễ và mốc 17:00 (không
              dùng AI tính toán). Bấm <strong>“Nhờ AI kiểm tra”</strong> ở từng đơn bên dưới để
              trợ lý AI tra cứu chứng từ và giải thích nguyên nhân.
            </span>
          </div>

          {/* Quick BTC Case Chips + Filters (shown when BTC bundle is active) */}
          {btcResult && activeBtcWorkspace ? (
            <>
              <div className="golden-bar">
                <span className="golden-bar-label">{t("goldenLabel")}</span>
                {activeBtcWorkspace.golden_orders.map((g) => (
                  <button
                    key={g.order_id}
                    type="button"
                    className={`btn btn-chip${activeOrderId === g.order_id ? " is-active" : ""}`}
                    onClick={() => void handleRunAgentOnOrder(g.order_id, g.merchant_id, false)}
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
                    {g.merchant_id !== session.merchantId ? (
                      <span
                        className="mono"
                        translate="no"
                        style={{ fontSize: 11, color: "var(--fg-muted)" }}
                      >
                        · {g.merchant_id}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              <div className="ledger-toolbar">
                <div className="filter-group">
                  <div className="search-input-wrap">
                    <Search size={14} aria-hidden="true" className="search-input-icon" />
                    <input
                      type="search"
                      id="order-ref-search"
                      className="input input--with-icon"
                      style={{ width: 228 }}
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
                    minWidth={168}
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
            </>
          ) : null}

          <div
            className="table-scroll"
            role="region"
            aria-label="Bảng kết quả đối soát theo hợp đồng"
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Kênh bán & Ngày hẹn tiền về</th>
                  <th scope="col">Tình trạng</th>
                  <th scope="col" className="num">
                    Đáng ra nhận
                  </th>
                  <th scope="col" className="num">
                    Thực nhận
                  </th>
                  <th scope="col" className="num">
                    Chênh lệch
                  </th>
                  <th scope="col" className="num">
                    Bước 3: Trợ lý AI
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayedOrders.length > 0 ? (
                  displayedOrders.map((row) => {
                    const isRunningThis =
                      investigateMutation.isPending && activeOrderId === row.order_id;
                    const isSelected = activeOrderId === row.order_id;
                    return (
                      <tr key={row.order_id}>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                            <button
                              type="button"
                              className="row-id-btn mono"
                              translate="no"
                              onClick={() => setDrawerOrderId(row.order_id)}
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
                            <span style={{ fontWeight: 600 }}>
                              {row.provider_code} · {row.channel_group_vi}
                            </span>
                            <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                              Hẹn về: {row.expected_payout_date ?? "—"}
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
                            className={`btn btn-sm btn-has-icon${
                              isSelected || (!activeOrderId && row.priority === "P0")
                                ? " btn-primary"
                                : ""
                            }`}
                            disabled={investigateMutation.isPending}
                            onClick={() =>
                              void handleRunAgentOnOrder(row.order_id, row.merchant_id, false)
                            }
                          >
                            <Bot size={13} aria-hidden="true" />
                            {isRunningThis
                              ? "AI đang kiểm tra…"
                              : row.is_exception
                                ? "Nhờ AI kiểm tra"
                                : "Xem lý do đang chờ"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 24 }}>
                      Không có đơn hàng nào khớp bộ lọc hiện tại.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* STEP 3 & STEP 4: INLINE AI CHECK + HUMAN APPROVAL */}
      {investigation ? (
        <section
          ref={aiPanelRef}
          className="section-block"
          aria-label="Bước 3 và Bước 4 — Trợ lý AI kiểm tra chứng từ và gửi người duyệt"
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag">Bước 3 · Trợ lý AI</span>
              <h2 className="section-title mono" translate="no">
                {investigation.order_id}
              </h2>
              <PriorityBadge
                priority={investigation.priority}
                rootCauseCode={investigation.root_cause_code}
                label={investigation.root_cause_name_vi}
              />
              <span
                className="meta-tag"
                title={
                  investigation.ai_mode === "live_tool_calling"
                    ? `Mô hình: ${investigation.llm_metadata.model}`
                    : "Chế độ kiểm tra nội bộ"
                }
              >
                {investigation.ai_mode === "live_tool_calling"
                  ? "AI đang hoạt động"
                  : "Chế độ nội bộ (chưa gắn API)"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm btn-has-icon"
                onClick={() => setDrawerOrderId(investigation.order_id)}
              >
                <ArrowUpRight size={13} aria-hidden="true" />
                Xem hành trình tiền & Tải hồ sơ
              </button>
            </div>
          </div>

          {investigation.llm_metadata.fallback_reason ? (
            <div className="banner" role="status">
              <span>
                Kết nối AI bên ngoài phản hồi chậm ({investigation.llm_metadata.fallback_reason}) —
                hệ thống tự chuyển sang chế độ nội bộ để trả kết quả ngay.
              </span>
            </div>
          ) : null}

          <div className="guardrail-pills" aria-label="Nguyên tắc an toàn khi dùng trợ lý AI">
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Không để AI tự tính tiền
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Chỉ xem, không tự sửa sổ
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Ẩn tên & số điện thoại khách
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Có {investigation.cited_evidence_ids.length} mã chứng từ kèm theo
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Chờ người duyệt mới gửi
            </span>
          </div>

          <div className="split-grid">
            {/* LEFT: Plain-Vietnamese AI inspection checklist */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <h3 className="section-title">
                Các hồ sơ AI vừa mở ra đối chiếu ({investigation.tool_trace.length} mục)
              </h3>
              <div className="trace-list">
                {investigation.tool_trace.map((step) => {
                  const isOpen = expandedTraceStep === step.step;
                  const friendlyTitle = TOOL_LABEL_VI[step.tool_name] ?? step.tool_name;
                  return (
                    <div key={`${step.step}-${step.tool_name}`} className="trace-item">
                      <button
                        type="button"
                        className="trace-summary-btn"
                        aria-expanded={isOpen}
                        title={`Nhấn để xem dữ liệu kỹ thuật (${step.tool_name})`}
                        onClick={() => setExpandedTraceStep(isOpen ? null : step.step)}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 2,
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {isOpen ? (
                              <ChevronDown size={14} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={14} aria-hidden="true" />
                            )}
                            <strong style={{ fontWeight: 600 }}>
                              {step.step}. {friendlyTitle}
                            </strong>
                          </span>
                          <span
                            style={{
                              fontSize: 12,
                              color: "var(--fg-secondary)",
                              paddingLeft: 20,
                            }}
                          >
                            {step.summary}
                          </span>
                        </div>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: "var(--brand-primary)",
                            flexShrink: 0,
                          }}
                        >
                          <Check size={13} aria-hidden="true" />
                          Đã xem
                        </span>
                      </button>
                      {isOpen ? (
                        <div style={{ padding: "0 12px 10px 32px" }}>
                          <div style={{ fontSize: 11.5, color: "var(--fg-muted)", marginBottom: 6 }}>
                            Dữ liệu kỹ thuật:{" "}
                            <code className="mono" translate="no">
                              {step.tool_name}
                            </code>{" "}
                            · {step.duration_ms}ms
                            {step.cited_records.length > 0 ? (
                              <>
                                {" "}
                                · Mã chứng từ:{" "}
                                <span className="mono" translate="no">
                                  {step.cited_records.join(", ")}
                                </span>
                              </>
                            ) : null}
                          </div>
                          <pre className="code-box" style={{ maxHeight: 160 }} translate="no">
                            {JSON.stringify(step.output_preview, null, 2)}
                          </pre>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Summary + Draft + Step 4 Approval */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              <h3 className="section-title">Kết luận đối chiếu & Bước 4 (Gửi người duyệt)</h3>

              <div className="banner">
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <strong>{investigation.summary_vi}</strong>
                  <span style={{ color: "var(--fg-secondary)" }}>{investigation.explanation_vi}</span>
                  <span style={{ fontSize: 12, color: "var(--brand-primary)", fontWeight: 600 }}>
                    Gợi ý xử lý: {investigation.recommended_action_vi}
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                    <span className="meta-tag">
                      Bộ phận phụ trách: <strong>{investigation.default_owner_vi}</strong>
                    </span>
                    {investigation.is_exception ? (
                      <span className="meta-tag">
                        {investigation.requires_two_approvers
                          ? "Cần 2 người duyệt (Kế toán & Chủ quán)"
                          : "Cần 1 người duyệt (Kế toán)"}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {investigation.is_exception ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span className="field-label">
                      Nội dung mẫu gửi đối tác (AI soạn sẵn, chưa tự gửi)
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-has-icon"
                      onClick={() => void handleCopyClaim()}
                    >
                      {copiedClaim ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      {copiedClaim ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                  <pre className="code-box" style={{ maxHeight: 150 }}>
                    {investigation.claim_draft_vi}
                  </pre>
                </div>
              ) : null}

              {!investigation.is_exception ? (
                <div className="step4-box step4-box--locked">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Lock size={15} color="var(--brand-primary)" aria-hidden="true" />
                    <strong>Chưa cần khiếu nại — Đang trong thời gian chờ</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    Đơn này đã khớp tiền hoặc đặt sau 17:00 nên vẫn còn trong thời hạn chuyển khoản.
                    Hệ thống tự khóa nút gửi để tránh khiếu nại nhầm đối tác.
                  </p>
                  <button type="button" className="btn btn-has-icon" disabled>
                    <Lock size={14} aria-hidden="true" />
                    Đơn còn trong hạn — Chưa cần khiếu nại
                  </button>
                </div>
              ) : createdApproval && createdApproval.orderId === investigation.order_id ? (
                <div className="step4-box step4-box--done" role="status">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <CheckCircle2 size={16} color="var(--brand-primary)" aria-hidden="true" />
                    <strong>
                      Bước 4: Đã tạo phiếu duyệt{" "}
                      <span className="mono" translate="no">
                        {createdApproval.approvalId}
                      </span>
                    </strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    {createdApproval.requiredApprovers >= 2
                      ? "Phiếu này cần 2 người ký duyệt lần lượt (Kế toán lập và Chủ quán duyệt cuối; một người không thể tự duyệt cả 2 bước) và đã lưu lại lịch sử."
                      : "Phiếu đã chuyển vào danh sách chờ duyệt và được lưu lại trong lịch sử thao tác."}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link to="/approvals" className="btn btn-primary btn-sm btn-has-icon">
                      Mở mục Duyệt xử lý
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                    <Link to="/governance" className="btn btn-sm btn-has-icon">
                      Xem Lịch sử thao tác
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="step4-box">
                  <div style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    <strong>Bước 4 — Chờ người duyệt quyết định:</strong>{" "}
                    {investigation.requires_two_approvers
                      ? "Đơn thuộc nhóm khẩn cấp hoặc trên 1.000.000 ₫ nên cần cả Kế toán và Chủ quán cùng duyệt."
                      : "Đơn đủ căn cứ xử lý — gửi Kế toán xác nhận và lưu chứng từ đối chiếu."}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-has-icon"
                    disabled={investigateMutation.isPending}
                    onClick={() =>
                      void handleRunAgentOnOrder(
                        investigation.order_id,
                        investigation.merchant_id,
                        true,
                      )
                    }
                  >
                    <Send size={14} aria-hidden="true" />
                    {investigateMutation.isPending
                      ? "Đang gửi phiếu duyệt…"
                      : investigation.requires_two_approvers
                        ? "Bước 4: Gửi người duyệt (cần 2 người ký)"
                        : "Bước 4: Gửi người duyệt"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* VPBANK RECOMMENDATIONS, 6-CHANNEL BREAKDOWN & NON-SALES LINES (VISIBLE RIGHT AFTER STEP 2 FOR BTC BUNDLE) */}
      {btcResult && activeBtcWorkspace ? (
        <section className="ledger-sheet" aria-label="Gợi ý dịch vụ VPBank, kênh bán và giao dịch ngoài bán hàng">
          <div className="ledger-toolbar">
            <div className="seg-tabs" role="tablist" aria-label="Chế độ xem kênh bán và dịch vụ VPBank">
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === "vpbank"}
                className={`seg-tab${bottomTab === "vpbank" ? " is-active" : ""}`}
                onClick={() => setBottomTab("vpbank")}
              >
                Gợi ý dịch vụ VPBank ({activeBtcWorkspace.vpbank_fit.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === "channels"}
                className={`seg-tab${bottomTab === "channels" ? " is-active" : ""}`}
                onClick={() => setBottomTab("channels")}
              >
                Theo 6 kênh bán ({activeBtcWorkspace.channels_6.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomTab === "nonsales"}
                className={`seg-tab${bottomTab === "nonsales" ? " is-active" : ""}`}
                onClick={() => setBottomTab("nonsales")}
              >
                Ngoài bán hàng & Điều chỉnh kỳ (
                {(activeBtcWorkspace.non_sales_lines?.length ?? 0) +
                  (activeBtcWorkspace.period_adjustments?.length ?? 0)}
                )
              </button>
            </div>
            <span className="meta-tag">{activeBtcWorkspace.merchant.merchant_name}</span>
          </div>

          {bottomTab === "vpbank" ? (
            <div className="table-scroll" role="region" aria-label="Gợi ý dịch vụ VPBank phù hợp" tabIndex={0}>
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Giải pháp gợi ý</th>
                    <th scope="col">Mức ưu tiên</th>
                    <th scope="col">Phương án tốt nhất thị trường</th>
                    <th scope="col">Phương án VPBank gần nhất</th>
                  </tr>
                </thead>
                <tbody>
                  {activeBtcWorkspace.vpbank_fit.map((rec) => (
                    <tr key={rec.product}>
                      <td style={{ fontWeight: 600, color: "var(--brand-primary)" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span>{rec.product}</span>
                          {rec.is_market_first ? (
                            <span className="meta-tag" style={{ alignSelf: "flex-start" }}>
                              Giữ kênh thị trường + gom đầu nhận VPBank
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <span className="meta-tag">{rec.priority}</span>
                      </td>
                      <td style={{ color: "var(--fg-secondary)", fontSize: 12.5 }}>
                        {rec.market_best_vi}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{ color: "var(--fg-primary)", fontSize: 12.5 }}>
                            {rec.vpbank_closest_vi}
                          </span>
                          {rec.fee_note ? (
                            <span style={{ color: "var(--fg-muted)", fontSize: 11.5 }}>
                              Lưu ý: {rec.fee_note}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : bottomTab === "channels" ? (
            <div className="table-scroll" role="region" aria-label="Thống kê theo 6 kênh bán hàng" tabIndex={0}>
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Kênh bán</th>
                    <th scope="col" className="num">
                      Số đơn
                    </th>
                    <th scope="col" className="num">
                      Đáng ra nhận
                    </th>
                    <th scope="col" className="num">
                      Tiền đang lệch
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...activeBtcWorkspace.channels_6]
                    .sort((a, b) => b.leakage_vnd - a.leakage_vnd)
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
              aria-label="Báo có ngoài bán hàng và điều chỉnh kỳ đã tách khỏi doanh thu"
              tabIndex={0}
            >
              <div className="guided-callout" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                <span>
                  Hệ thống tự động tách riêng tiền lãi ngân hàng, phí tài khoản, tiền chủ quán nạp
                  thêm và các khoản cấn trừ quảng cáo không gắn đơn để không cộng nhầm vào doanh thu
                  bán hàng.
                </span>
              </div>
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Mã chứng từ</th>
                    <th scope="col">Loại giao dịch</th>
                    <th scope="col" className="num">
                      Số tiền
                    </th>
                    <th scope="col">Nội dung & Hướng dẫn hạch toán</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeBtcWorkspace.non_sales_lines ?? []).map((line) => (
                    <tr key={line.statement_line_id}>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                          <span className="mono" style={{ fontWeight: 600 }} translate="no">
                            {line.statement_line_id}
                          </span>
                          <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                            {line.booking_date}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span className="meta-tag">{line.category_vi}</span>
                          {line.aml_risk === "high" ? (
                            <span className="prio-badge prio-P1">Cần kiểm tra trộn dòng tiền</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="num mono" style={{ fontWeight: 600 }}>
                        {formatVnd(line.amount_vnd, locale)}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontSize: 12.5 }}>{line.advisory_vi || line.description}</span>
                          {line.description && line.advisory_vi ? (
                            <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                              Sao kê: {line.description}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(activeBtcWorkspace.period_adjustments ?? []).map((adj) => (
                    <tr key={adj.line_id}>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                          <span className="mono" style={{ fontWeight: 600 }} translate="no">
                            {adj.line_id}
                          </span>
                          <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                            {adj.settlement_id}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="meta-tag">Điều chỉnh kỳ · {adj.provider_code}</span>
                      </td>
                      <td className="num mono" style={{ fontWeight: 600 }}>
                        {formatVnd(adj.amount_vnd, locale)}
                      </td>
                      <td style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                        {adj.description || "Khoản cấn trừ theo kỳ không gắn mã đơn hàng."}
                      </td>
                    </tr>
                  ))}
                  {(activeBtcWorkspace.non_sales_lines?.length ?? 0) === 0 &&
                  (activeBtcWorkspace.period_adjustments?.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--fg-muted)" }}>
                        Cửa hàng này không có giao dịch ngoài bán hàng hoặc khoản điều chỉnh kỳ nào.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <InvestigationDrawer
        merchantId={
          investigation && investigation.order_id === drawerOrderId
            ? investigation.merchant_id
            : session.merchantId
        }
        orderId={drawerOrderId}
        onClose={() => setDrawerOrderId(null)}
      />
    </div>
  );
}

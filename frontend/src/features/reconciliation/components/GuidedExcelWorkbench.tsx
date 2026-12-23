import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Lock,
  Play,
  RotateCcw,
  Search,
  Send,
  Settings2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAgentConfig } from "../../../providers/AgentConfigProvider";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { useWorkbench } from "../../../providers/WorkbenchProvider";
import { parseSpreadsheetPreview } from "../../../shared/files/spreadsheetPreview";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import {
  cleanEmDash,
  trChannel,
  trGuardrailDetail,
  trInvestigationCopy,
  trOwner,
  trRequiredDocuments,
  trRootCauseName,
  trToolStepSummary,
} from "../../../shared/i18n/domainLabels";
import { Checkbox } from "../../../shared/ui/Checkbox";
import { CustomSelect, SelectOption } from "../../../shared/ui/CustomSelect";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { SortHeader } from "../../../shared/ui/SortHeader";
import { useAgentSpec } from "../../agent-settings/hooks";
import { useCreateApprovalMutation } from "../../approvals/hooks";
import { IngestDropzoneCard } from "../../ingest/components/IngestDropzoneCard";
import {
  useClearUploadedOrdersMutation,
  useUploadBatchMutation,
  useUploadBtcBundleMutation,
} from "../../ingest/hooks";
import { InvestigationDrawer } from "../../investigation/components/InvestigationDrawer";
import { useInvestigateOrderStreamMutation } from "../../investigation/hooks";
import { ToolCallStep } from "../../investigation/types";
import { useMerchantWorkspace } from "../hooks";
import { LedgerOrderRow } from "../types";

const CHANNEL_LABEL: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    cod: "Giao hàng thu hộ",
    card: "Quẹt thẻ POS / Web",
    pos: "Quẹt thẻ POS / Web",
    ewallet: "Ví điện tử & QR cổng",
    vietqr: "Chuyển khoản VietQR",
    qr: "Chuyển khoản VietQR",
    marketplace: "Sàn thương mại điện tử",
    shopee: "Sàn thương mại điện tử",
    cash: "Tiền mặt tại quầy",
  },
  en: {
    cod: "COD Delivery",
    card: "Card (POS / Web)",
    pos: "Card (POS / Web)",
    ewallet: "E-Wallet & Gateway QR",
    vietqr: "VietQR Transfer",
    qr: "VietQR Transfer",
    marketplace: "E-Commerce Marketplace",
    shopee: "E-Commerce Marketplace",
    cash: "In-Store Cash",
  },
};

const TOOL_LABEL: Record<"vi" | "en", Record<string, string>> = {
  vi: {
    tool_get_order: "Xem hồ sơ đơn hàng",
    tool_get_contract: "Tra biểu phí hợp đồng",
    tool_get_payments: "Kiểm tra giao dịch thanh toán",
    tool_get_settlements: "Đọc bảng kê chuyển tiền",
    tool_get_carrier_cod: "Đối chiếu vận đơn giao hàng",
    tool_get_bank_txns: "Soát sao kê ngân hàng",
    tool_get_gl_entries: "Kiểm tra sổ sách kế toán",
    tool_get_reconciliation_verdict: "Lấy kết quả chênh lệch đã tính",
  },
  en: {
    tool_get_order: "Read sales order record",
    tool_get_contract: "Check contract fee schedule",
    tool_get_payments: "Inspect payment captures",
    tool_get_settlements: "Read payout settlement lines",
    tool_get_carrier_cod: "Verify carrier COD shipment",
    tool_get_bank_txns: "Match bank statement credits",
    tool_get_gl_entries: "Check AR / GL journal entries",
    tool_get_reconciliation_verdict: "Fetch deterministic verdict",
  },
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

const BTC_BOOK_GROUPS: Array<{ titleVi: string; titleEn: string; files: string[] }> = [
  {
    titleVi: "1. Sổ bán hàng",
    titleEn: "1. Sales Orders",
    files: ["sales_orders.csv", "merchants.csv", "order_lines.csv"],
  },
  {
    titleVi: "2. Thu tiền & Giao hàng",
    titleEn: "2. Payments & COD",
    files: ["payments.csv", "cod_shipments.csv", "refunds.csv", "cash_drawer_daily.csv"],
  },
  {
    titleVi: "3. Đợt chuyển tiền gộp",
    titleEn: "3. Batch Settlements",
    files: ["settlements.csv", "settlement_lines.csv"],
  },
  {
    titleVi: "4. Sao kê ngân hàng",
    titleEn: "4. Bank Statements",
    files: ["bank_statement.csv", "bank_accounts.csv"],
  },
  {
    titleVi: "5. Sổ kế toán & Hợp đồng",
    titleEn: "5. GL & Contracts",
    files: ["ar_subledger.csv", "gl_journal.csv", "merchant_provider_contracts.csv", "root_causes.csv"],
  },
];

function baseFileName(name: string): string {
  return name.replace(/\\/g, "/").split("/").pop()?.trim() || name;
}

export function GuidedExcelWorkbench() {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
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
  const investigateMutation = useInvestigateOrderStreamMutation(session.merchantId);
  const createApprovalMutation = useCreateApprovalMutation(session.merchantId);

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
  const [followUpQuestion, setFollowUpQuestion] = useState("");
  const [streamStageMsg, setStreamStageMsg] = useState<string | null>(null);
  const [streamSteps, setStreamSteps] = useState<ToolCallStep[]>([]);
  const [previewSortDir, setPreviewSortDir] = useState<"ascending" | "descending">("ascending");
  const [orderSortDir, setOrderSortDir] = useState<"ascending" | "descending">("ascending");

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
    () =>
      vi
        ? [
            { value: "", label: t("allPriorities") },
            { value: "P0", label: "Khẩn cấp · Tiền khách hàng" },
            { value: "P1", label: "Ưu tiên cao · Thu hộ & Quầy" },
            { value: "P2", label: "Cần xử lý · Lệch phí đối tác" },
            { value: "P3", label: "Kiểm tra sổ · Ghi nhận nội bộ" },
            { value: "P4", label: "Ổn định · Đã khớp hoặc chờ về" },
          ]
        : [
            { value: "", label: t("allPriorities") },
            { value: "P0", label: "P0 Critical · Customer funds" },
            { value: "P1", label: "P1 High · Overdue COD & POS" },
            { value: "P2", label: "P2 Action · Fee & payout variance" },
            { value: "P3", label: "P3 Ledger · Internal accrual" },
            { value: "P4", label: "P4 Healthy · Matched or waiting" },
          ],
    [t, vi],
  );

  const channelOptions: SelectOption[] = useMemo(
    () =>
      vi
        ? [
            { value: "", label: t("allChannels") },
            { value: "cod", label: "Giao hàng thu hộ" },
            { value: "vietqr_transfer", label: "VietQR & Chuyển khoản" },
            { value: "card", label: "Thẻ POS / Web" },
            { value: "ewallet", label: "Ví điện tử" },
            { value: "marketplace", label: "Sàn TMĐT" },
            { value: "cash", label: "Tiền mặt" },
          ]
        : [
            { value: "", label: t("allChannels") },
            { value: "cod", label: "COD Delivery" },
            { value: "vietqr_transfer", label: "VietQR & Transfer" },
            { value: "card", label: "Card (POS / Web)" },
            { value: "ewallet", label: "E-Wallet" },
            { value: "marketplace", label: "Marketplace" },
            { value: "cash", label: "In-Store Cash" },
          ],
    [t, vi],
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
    const base =
      btcResult && activeBtcWorkspace
        ? activeBtcWorkspace.orders
        : singleResult
          ? singleResult.orders
          : [];
    return orderSortDir === "ascending" ? base : [...base].reverse();
  }, [activeBtcWorkspace, btcResult, orderSortDir, singleResult]);

  const metrics = useMemo(() => {
    if (btcResult && activeBtcWorkspace) {
      return {
        totalOrders: activeBtcWorkspace.kpis.total_orders,
        expectedNet: activeBtcWorkspace.kpis.expected_net_vnd,
        actualReceived: activeBtcWorkspace.kpis.actual_received_vnd,
        exposureAbs: activeBtcWorkspace.kpis.open_exposure_abs_vnd,
        exceptions: activeBtcWorkspace.kpis.exception_orders,
        cleanOrWait: activeBtcWorkspace.kpis.matched_orders,
        matchRatePct: activeBtcWorkspace.kpis.match_rate_pct,
        effectiveFeePct: activeBtcWorkspace.kpis.effective_fee_pct ?? "0.00",
        avgSettlementDays: activeBtcWorkspace.kpis.avg_settlement_days ?? null,
      };
    }
    if (singleResult) {
      let expectedNet = 0;
      let actualReceived = 0;
      for (const o of singleResult.orders) {
        expectedNet += o.contractual_net_vnd;
        actualReceived += o.actual_received_vnd;
      }
      const rate =
        singleResult.ingested_count > 0
          ? ((singleResult.clean_or_wait_count * 100) / singleResult.ingested_count).toFixed(2)
          : "100.00";
      return {
        totalOrders: singleResult.ingested_count,
        expectedNet,
        actualReceived,
        exposureAbs: singleResult.total_exposure_vnd,
        exceptions: singleResult.exception_count,
        cleanOrWait: singleResult.clean_or_wait_count,
        matchRatePct: rate,
        effectiveFeePct: null,
        avgSettlementDays: null,
      };
    }
    return {
      totalOrders: singlePreview ? singlePreview.rows.length : 0,
      expectedNet: 0,
      actualReceived: 0,
      exposureAbs: 0,
      exceptions: 0,
      cleanOrWait: 0,
      matchRatePct: null,
      effectiveFeePct: null,
      avgSettlementDays: null,
    };
  }, [activeBtcWorkspace, btcResult, singlePreview, singleResult]);

  const handleOpenSeededDemo = () => {
    const ws = liveWorkspaceQuery.data;
    if (!ws) return;
    setErrorMsg(null);
    setSelectedFile(null);
    setSinglePreview(null);
    setSingleResult(null);
    setBtcDraft(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);
    setExpandedTraceStep(null);
    setBtcResult({
      batch_id: "SEEDED-BTC-40",
      mode: "seeded_sandbox",
      files_received: ["revenue_assurance.sqlite", "merchant_provider_contracts.csv", "root_causes.csv"],
      file_stats: [],
      total_merchants: 40,
      total_orders: 2400,
      total_exceptions: ws.kpis.exception_orders,
      merchant_id: ws.merchant.merchant_id,
      workspace: ws,
    });
  };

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
          vi
            ? "Thư mục vừa chọn chưa thấy file sales_orders.csv hoặc revenue_assurance.sqlite. Bạn chọn đúng thư mục dữ liệu BTC nhé."
            : "The selected folder has no sales_orders.csv or revenue_assurance.sqlite. Please choose the BTC dataset folder.",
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
        setErrorMsg(
          vi
            ? "File vừa chọn chưa có dòng đơn hàng nào. Bạn kiểm tra lại dòng tiêu đề nhé."
            : "The selected file has no order rows. Please check the header row.",
        );
        return;
      }
      setSinglePreview(parsed);
    } catch (err) {
      setSinglePreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : vi
            ? "Không đọc được file này. Hãy chọn thư mục dữ liệu BTC, file Excel (.xlsx) hoặc CSV."
            : "Could not read this file. Choose the BTC dataset folder, an Excel (.xlsx) file or CSV.",
      );
    }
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
            : vi
              ? "Chưa ghép đối soát được bộ dữ liệu BTC. Kiểm tra lại kết nối máy chủ."
              : "Could not reconcile the BTC dataset. Check the server connection.",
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
            : vi
              ? "Chưa tính đối soát được cho file này. Kiểm tra lại kết nối máy chủ."
              : "Could not reconcile this file. Check the server connection.",
        );
      }
    }
  };

  const handleRunAgentOnOrder = async (
    orderId: string,
    targetMerchantId = session.merchantId,
    createProposal = false,
    questionText = "",
  ) => {
    setErrorMsg(null);
    if (targetMerchantId !== session.merchantId) {
      switchMerchant(targetMerchantId);
    }
    setActiveOrderId(orderId);
    setStreamStageMsg(
      vi
        ? "Đang mở phiên kiểm tra an toàn (khóa phạm vi cửa hàng & che PII)…"
        : "Opening a safe inspection session (merchant scope lock & PII masking)…",
    );
    setStreamSteps([]);
    if (!createProposal) {
      setCreatedApproval(null);
    }
    window.setTimeout(() => {
      if (typeof aiPanelRef.current?.scrollIntoView === "function") {
        aiPanelRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }, 40);
    try {
      const res = await investigateMutation.mutateAsync({
        merchantId: targetMerchantId,
        orderId,
        question: questionText,
        createProposal,
        onStage: (msg) => setStreamStageMsg(msg),
        onToolStep: (step) =>
          setStreamSteps((prev) =>
            prev.some((p) => p.step === step.step && p.tool_name === step.tool_name)
              ? prev
              : [...prev, step],
          ),
      });
      setInvestigation(res.investigation);
      setStreamStageMsg(null);
      setStreamSteps([]);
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
      setStreamStageMsg(null);
      setStreamSteps([]);
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Trợ lý AI chưa kiểm tra được đơn hàng này."
            : "The AI assistant could not inspect this order.",
      );
    }
  };

  const handleSubmitStep4Approval = async () => {
    if (!investigation || !investigation.is_exception) return;
    setErrorMsg(null);
    try {
      const res = await createApprovalMutation.mutateAsync({
        merchantId: investigation.merchant_id,
        orderId: investigation.order_id,
        rationale: trInvestigationCopy(investigation, locale).action,
      });
      setCreatedApproval({
        approvalId: res.approval.approval_id,
        orderId: investigation.order_id,
        status: res.approval.status,
        requiredApprovers: res.approval.required_approvers,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Không thể tạo phiếu duyệt cho đơn hàng này."
            : "Could not create an approval ticket for this order.",
      );
    }
  };

  const handleExportOrdersCsv = () => {
    if (displayedOrders.length === 0) return;
    const esc = (v: string | number | boolean | null | undefined) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      "order_id",
      "merchant_id",
      "channel_group",
      "provider_code",
      "order_time",
      "expected_payout_date",
      "overdue_days",
      "priority",
      "root_cause_code",
      vi ? "root_cause_name_vi" : "root_cause_name_en",
      "contractual_net_vnd",
      "actual_received_vnd",
      "open_exposure_vnd",
      "requires_two_approvers",
    ].join(",");
    const lines = displayedOrders.map((o) =>
      [
        o.order_id,
        o.merchant_id,
        vi ? o.channel_group_vi : trChannel(o.channel_group_vi, "en"),
        o.provider_code,
        o.order_time,
        o.expected_payout_date ?? "",
        o.overdue_days,
        o.priority,
        o.root_cause_code,
        vi ? o.root_cause_name_vi : trRootCauseName(o.root_cause_code, o.root_cause_name_vi, "en"),
        o.contractual_net_vnd,
        o.actual_received_vnd,
        o.open_exposure_vnd,
        o.requires_two_approvers ? "YES" : "NO",
      ]
        .map(esc)
        .join(","),
    );
    const blob = new Blob(["\ufeff" + [header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `revguard_${session.merchantId}_reconciliation.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyClaim = async () => {
    if (!investigation) return;
    const claimDraft = trInvestigationCopy(investigation, locale).claimDraft;
    if (!claimDraft) return;
    try {
      await navigator.clipboard.writeText(claimDraft);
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
      title: vi ? "Tải bảng kê" : "Upload Sheet",
      desc: btcDraft
        ? vi
          ? `${btcDraft.fileNames.length} tệp`
          : `${btcDraft.fileNames.length} files`
        : singlePreview
          ? vi
            ? `Đã đọc ${singlePreview.rows.length} đơn`
            : `Read ${singlePreview.rows.length} orders`
          : vi
            ? "Chưa có đơn hàng"
            : "No orders loaded",
      done: hasStep2,
      active: currentStage === 1,
    },
    {
      num: 2,
      title: vi ? "Tính tiền & soát lệch" : "Contract Match",
      desc: hasStep2
        ? vi
          ? `${metrics.exceptions} đơn lệch · ${metrics.cleanOrWait} ổn định`
          : `${metrics.exceptions} exceptions · ${metrics.cleanOrWait} clean`
        : vi
          ? "Tính theo hợp đồng"
          : "Deterministic math",
      done: Boolean(investigation || createdApproval),
      active: currentStage === 2,
    },
    {
      num: 3,
      title: vi ? "Trợ lý AI kiểm tra" : "AI Inspection",
      desc: investigation
        ? vi
          ? `Đã xem ${investigation.readonly_tools_used} nguồn`
          : `Checked ${investigation.readonly_tools_used} sources`
        : effectiveLive
          ? vi
            ? "Đã nối AI trực tiếp"
            : "Live AI connected"
          : vi
            ? "Chế độ nội bộ"
            : "Built-in mode",
      done: Boolean(createdApproval),
      active: currentStage === 3,
    },
    {
      num: 4,
      title: vi ? "Người duyệt & lưu sổ" : "Human Approval",
      desc: createdApproval
        ? vi
          ? `Phiếu ${createdApproval.approvalId}`
          : `Ticket ${createdApproval.approvalId}`
        : vi
          ? "Cần 1–2 người duyệt"
          : "1–2 approvers",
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
      <ol
        className="guided-stepper"
        aria-label={
          vi ? "4 bước kiểm tra tiền hàng cùng trợ lý AI" : "4-step AI revenue reconciliation flow"
        }
      >
        {stepsMeta.map((step) => (
          <li
            key={step.num}
            className={`guided-step${step.active ? " is-active" : ""}${step.done ? " is-done" : ""}`}
            aria-current={step.active ? "step" : undefined}
          >
            <span className="guided-step-num mono" aria-hidden="true">
              {step.done && !step.active ? <Check size={13} /> : step.num}
            </span>
            <strong className="guided-step-title">{step.title}</strong>
          </li>
        ))}
      </ol>

      {/* AI Connection Status Strip */}
      <div className="ai-slot-bar">
        <div className="ai-slot-info">
          <Bot size={15} color="var(--brand-primary)" aria-hidden="true" />
          {effectiveLive ? (
            <span>
              <strong>
                {vi ? "Trợ lý AI đang kết nối trực tiếp" : "Live AI Assistant connected"}
              </strong>{" "}
              <span className="mono" translate="no">
                ({activeModelName})
              </span>
            </span>
          ) : (
            <span>
              <strong>
                {vi ? "Trợ lý AI đang chạy chế độ nội bộ" : "AI Assistant running in built-in mode"}
              </strong>
            </span>
          )}
        </div>
        <div className="ai-slot-actions">
          <Link to="/settings" className="btn btn-sm btn-has-icon">
            <Settings2 size={13} aria-hidden="true" />
            {effectiveLive
              ? vi
                ? "Cấu hình AI"
                : "AI Settings"
              : vi
                ? "Gắn khóa API"
                : "Connect API Key"}
          </Link>
          {hasStep1 || hasStep2 ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-has-icon"
              onClick={handleResetToBlank}
            >
              <RotateCcw size={13} aria-hidden="true" />
              {vi ? "Làm mới từ đầu" : "Start Over"}
            </button>
          ) : null}
        </div>
      </div>

      {/* Live Session Summary Strip (Only displayed once files or sample ledger are loaded) */}
      {hasStep1 || hasStep2 ? (
        <section
          className="summary-strip"
          aria-label={vi ? "Tóm tắt lô bảng kê đang kiểm tra" : "Active reconciliation batch summary"}
        >
          <div className="summary-cell">
            <div className="summary-label">{vi ? "Số đơn trong phiên" : "Orders in Session"}</div>
            <div className="summary-value tabular">{metrics.totalOrders}</div>
            {hasStep2 ? (
              <div className="summary-meta tabular">
                {vi
                  ? `${metrics.matchRatePct}% khớp · ${metrics.exceptions} lệch`
                  : `${metrics.matchRatePct}% matched · ${metrics.exceptions} exc`}
              </div>
            ) : null}
          </div>
          <div className="summary-cell">
            <div className="summary-label">
              {vi ? "Đáng ra nhận" : "Expected Net"}
            </div>
            <div className="summary-value mono">{formatVnd(metrics.expectedNet, locale)}</div>
            {metrics.effectiveFeePct ? (
              <div className="summary-meta tabular">
                {vi ? `Phí TB ${metrics.effectiveFeePct}%` : `Avg fee ${metrics.effectiveFeePct}%`}
              </div>
            ) : null}
          </div>
          <div className="summary-cell">
            <div className="summary-label">
              {vi ? "Thực nhận" : "Actual Received"}
            </div>
            <div className="summary-value mono">{formatVnd(metrics.actualReceived, locale)}</div>
            {metrics.avgSettlementDays !== null ? (
              <div className="summary-meta tabular">
                {vi
                  ? `TB ${metrics.avgSettlementDays} ngày`
                  : `Avg ${metrics.avgSettlementDays}d`}
              </div>
            ) : null}
          </div>
          <div className="summary-cell">
            <div className="summary-label">{vi ? "Chênh lệch" : "Open Variance"}</div>
            <div
              className="summary-value mono"
              style={{
                color: metrics.exposureAbs > 0 ? "var(--prio-p0-fg)" : "var(--brand-primary)",
              }}
            >
              {formatVnd(metrics.exposureAbs, locale)}
            </div>
            {createdApproval ? (
              <div className="summary-meta mono">{createdApproval.approvalId}</div>
            ) : metrics.exceptions > 0 ? (
              <div className="summary-meta tabular">
                {vi ? `${metrics.exceptions} đơn lệch` : `${metrics.exceptions} exceptions`}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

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
        aria-label={vi ? "Chọn cả thư mục dữ liệu BTC" : "Select the entire BTC dataset folder"}
        onChange={(e) => void handleSelectIncomingFiles(e.target.files)}
      />

      <input
        ref={fileInputRef}
        id="guided-excel-input"
        type="file"
        className="sr-only"
        multiple
        accept=".xlsx,.xlsm,.csv,.sqlite,.db"
        aria-label={
          vi
            ? "Chọn file bảng kê Excel, nhiều file CSV hoặc tệp SQLite"
            : "Select an Excel sheet, multiple CSV files, or a SQLite database"
        }
        onChange={(e) => void handleSelectIncomingFiles(e.target.files)}
      />

      {/* STEP 0: CLEAN BLANK-SLATE UPLOAD ZONE */}
      {!hasStep1 && !hasStep2 ? (
        <IngestDropzoneCard
          onPickFolder={() => folderInputRef.current?.click()}
          onPickFiles={() => fileInputRef.current?.click()}
          onDropFiles={(files) => void handleSelectIncomingFiles(files)}
          onOpenSeededDemo={liveWorkspaceQuery.data ? handleOpenSeededDemo : undefined}
          seededOrdersCount={liveWorkspaceQuery.data?.kpis.total_orders}
        />
      ) : null}

      {/* STEP 1A: MULTI-FILE BTC FOLDER PREVIEW (BEFORE STEP 2) */}
      {btcDraft && !btcResult ? (
        <section
          className="ledger-sheet"
          aria-label={
            vi ? "Bước 1 · Các bảng dữ liệu BTC vừa chọn" : "Step 1 · Detected BTC dataset tables"
          }
        >
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag">
                {vi ? "Bước 1 · Bộ dữ liệu BTC" : "Step 1 · BTC Dataset"}
              </span>
              <strong>
                {vi
                  ? `${btcDraft.fileNames.length} tệp đã nhận diện`
                  : `${btcDraft.fileNames.length} files detected`}
              </strong>
              <span className="meta-tag tabular">
                {btcDraft.totalKb.toLocaleString(vi ? "vi-VN" : "en-US")} KB
              </span>
              {btcDraft.hasSqlite ? (
                <span className="meta-tag">
                  {vi ? "Có tệp tổng hợp SQLite" : "Includes SQLite bundle"}
                </span>
              ) : null}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => folderInputRef.current?.click()}
              >
                {vi ? "Chọn thư mục khác" : "Pick Another Folder"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-has-icon"
                disabled={isRunningStep2}
                onClick={() => void handleRunStep2()}
              >
                <Play size={14} aria-hidden="true" />
                {isRunningStep2
                  ? vi
                    ? "Đang ghép 13 bảng & soát hợp đồng…"
                    : "Compiling 13 tables & matching contracts…"
                  : vi
                    ? "Bước 2: Ghép bảng & soát tiền theo hợp đồng"
                    : "Step 2: Compile Tables & Match Contracts"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>
                {vi
                  ? "Vai trò hiện tại chỉ có quyền xem, chưa nạp bộ dữ liệu cho cửa hàng được."
                  : "Current role is read-only and cannot upload store datasets."}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => switchRole("merchant_accountant")}
              >
                {vi ? "Đổi sang Kế toán cửa hàng" : "Switch to Store Accountant"}
              </button>
            </div>
          ) : null}

          <div className="btc-book-grid" style={{ padding: 14 }}>
            {BTC_BOOK_GROUPS.map((group) => {
              const matchedInGroup = group.files.filter((f) => btcFileSet.has(f));
              const ok = matchedInGroup.length > 0 || btcDraft.hasSqlite;
              const groupTitle = vi ? group.titleVi : group.titleEn;
              return (
                <div key={group.titleVi} className={`btc-book-card${ok ? " is-ready" : ""}`}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <strong style={{ fontSize: 12.5 }}>{groupTitle}</strong>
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
        <section
          className="ledger-sheet"
          aria-label={
            vi ? "Bước 1 · Dữ liệu vừa đọc từ bảng kê" : "Step 1 · Parsed sales sheet preview"
          }
        >
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                {vi ? "Bước 1" : "Step 1"} · {singlePreview.fileType.toUpperCase()}
              </span>
              <strong>{singlePreview.filename}</strong>
              <span className="meta-tag tabular">
                {vi ? `${singlePreview.rows.length} đơn hàng` : `${singlePreview.rows.length} orders`}
              </span>
              <span className="meta-tag">
                {singlePreview.totalPiiMasked > 0
                  ? vi
                    ? `Đã ẩn ${singlePreview.totalPiiMasked} thông tin cá nhân`
                    : `Masked ${singlePreview.totalPiiMasked} PII fields`
                  : vi
                    ? "Không lộ thông tin khách"
                    : "Customer PII protected"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                {vi ? "Chọn file khác" : "Pick Another File"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-has-icon"
                disabled={isRunningStep2}
                onClick={() => void handleRunStep2()}
              >
                <Play size={14} aria-hidden="true" />
                {isRunningStep2
                  ? vi
                    ? "Đang tính tiền & soát lệch…"
                    : "Matching contract fees…"
                  : vi
                    ? "Bước 2: Soát tiền theo hợp đồng"
                    : "Step 2: Match Against Contracts"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>
                {vi
                  ? "Vai trò hiện tại chỉ có quyền xem, chưa tải bảng kê cho cửa hàng được."
                  : "Current role is read-only and cannot upload sheets."}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => switchRole("merchant_accountant")}
              >
                {vi ? "Đổi sang Kế toán cửa hàng" : "Switch to Store Accountant"}
              </button>
            </div>
          ) : null}

          <div
            className="table-scroll"
            role="region"
            aria-label={vi ? "Bảng đơn hàng vừa đọc từ file" : "Parsed orders preview"}
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <SortHeader
                    label="#"
                    direction={previewSortDir}
                    onToggle={() =>
                      setPreviewSortDir((d) => (d === "ascending" ? "descending" : "ascending"))
                    }
                  />
                  <th scope="col">{vi ? "Mã đơn" : "Order"}</th>
                  <th scope="col">{vi ? "Kênh bán & Đối tác" : "Channel & Provider"}</th>
                  <th scope="col">{vi ? "Thời gian đặt" : "Order Time"}</th>
                  <th scope="col" className="num">
                    {vi ? "Giá trị đơn" : "Order Value"}
                  </th>
                  <th scope="col" className="num">
                    {vi ? "Tiền đã về" : "Received"}
                  </th>
                  <th scope="col">{vi ? "Trạng thái" : "State"}</th>
                </tr>
              </thead>
              <tbody>
                {(previewSortDir === "ascending"
                  ? singlePreview.rows
                  : [...singlePreview.rows].reverse()
                ).map((row) => (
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
                          {row.provider} ·{" "}
                          {CHANNEL_LABEL[locale][row.channel] ?? row.channel.toUpperCase()}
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
                      <span className="meta-tag">{vi ? "Chưa đối soát" : "Pending match"}</span>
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
        <section
          className="ledger-sheet"
          aria-label={
            vi ? "Bước 2 · Kết quả tính tiền theo hợp đồng" : "Step 2 · Contract reconciliation results"
          }
        >
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                {vi ? "Bước 2" : "Step 2"} · {btcResult ? btcResult.batch_id : singleResult?.batch_id}
              </span>
              <strong>
                {btcResult
                  ? vi
                    ? `Bộ dữ liệu BTC (${btcResult.total_merchants} cửa hàng · ${btcResult.total_orders} đơn)`
                    : `BTC Dataset (${btcResult.total_merchants} stores · ${btcResult.total_orders} orders)`
                  : singleResult?.filename}
              </strong>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {btcResult ? (
                <Link to="/insights" className="btn btn-sm btn-has-icon">
                  {t("tabInsights")}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              ) : null}
              <button
                type="button"
                className="btn btn-sm btn-has-icon"
                disabled={displayedOrders.length === 0}
                onClick={handleExportOrdersCsv}
              >
                <Download size={13} aria-hidden="true" />
                {vi ? `Xuất CSV (${displayedOrders.length})` : `Export CSV (${displayedOrders.length})`}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => folderInputRef.current?.click()}
              >
                {vi ? "Nạp thư mục khác" : "Load Another Folder"}
              </button>
            </div>
          </div>

          {btcResult && activeBtcWorkspace?.aging ? (
            <div
              className="golden-bar"
              style={{ borderTop: "1px solid var(--border-subtle)" }}
              aria-label={
                vi ? "Thời gian quá hạn của các đơn chênh lệch" : "Overdue aging of exception orders"
              }
            >
              <span className="golden-bar-label">
                {vi ? "Thời gian quá hạn:" : "Overdue aging:"}
              </span>
              {(
                [
                  ["0-7d", vi ? "0–7 ngày" : "0–7d"],
                  ["8-30d", vi ? "8–30 ngày" : "8–30d"],
                  ["31-60d", vi ? "31–60 ngày" : "31–60d"],
                  ["60d+", vi ? ">60 ngày" : ">60d"],
                ] as const
              ).map(([bucketKey, label]) => {
                const entry = activeBtcWorkspace.aging?.[bucketKey] ?? { count: 0, exposure_vnd: 0 };
                return (
                  <span
                    key={bucketKey}
                    className="meta-tag tabular"
                    style={
                      entry.count > 0 && (bucketKey === "31-60d" || bucketKey === "60d+")
                        ? { borderColor: "var(--prio-p1-fg)", color: "var(--prio-p1-fg)" }
                        : undefined
                    }
                  >
                    <strong>{label}:</strong>{" "}
                    {entry.count > 0
                      ? vi
                        ? `${entry.count} đơn · ${formatVnd(entry.exposure_vnd, locale)}`
                        : `${entry.count} ${entry.count === 1 ? "order" : "orders"} · ${formatVnd(entry.exposure_vnd, locale)}`
                      : vi
                        ? "0 đơn"
                        : "0 orders"}
                  </span>
                );
              })}
            </div>
          ) : null}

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
            aria-label={
              vi ? "Bảng kết quả đối soát theo hợp đồng" : "Contract reconciliation ledger"
            }
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">{t("colOrder")}</th>
                  <th scope="col">
                    {vi ? "Kênh bán" : "Channel"}
                  </th>
                  <th scope="col">{vi ? "Hẹn về" : "Due"}</th>
                  <SortHeader
                    label={t("colStatus")}
                    direction={orderSortDir}
                    onToggle={() =>
                      setOrderSortDir((d) => (d === "ascending" ? "descending" : "ascending"))
                    }
                  />
                  <th scope="col" className="num">
                    {t("colExpected")}
                  </th>
                  <th scope="col" className="num">
                    {t("colActual")}
                  </th>
                  <th scope="col" className="num">
                    {t("colExposure")}
                  </th>
                  <th scope="col" className="num">
                    {vi ? "Trợ lý AI" : "AI Check"}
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
                          <button
                            type="button"
                            className="row-id-btn mono"
                            translate="no"
                            onClick={() => {
                              window.dispatchEvent(new CustomEvent("revguard:close-assistant"));
                              setDrawerOrderId(row.order_id);
                            }}
                          >
                            {row.order_id}
                          </button>
                        </td>
                        <td style={{ fontWeight: 500 }}>
                          {row.provider_code} · {trChannel(row.channel_group_vi, locale)}
                        </td>
                        <td className="mono" style={{ fontSize: 12, color: "var(--fg-secondary)" }}>
                          {row.expected_payout_date ?? "-"}
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <PriorityBadge
                              priority={row.priority}
                              rootCauseCode={row.root_cause_code}
                              label={vi ? row.root_cause_name_vi : undefined}
                            />
                            {row.requires_two_approvers ? (
                              <span className="meta-tag">
                                {vi ? "2 cấp" : "2-step"}
                              </span>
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
                              ? vi
                                ? "Đang kiểm tra…"
                                : "Inspecting…"
                              : row.is_exception
                                ? vi
                                  ? "Nhờ AI kiểm tra"
                                  : "Inspect with AI"
                                : row.root_cause_code === "IN_TRANSIT"
                                  ? vi
                                    ? "Lý do chờ"
                                    : "Why waiting"
                                  : vi
                                    ? "Chi tiết"
                                    : "Details"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 24 }}>
                      {vi
                        ? "Không có đơn hàng nào khớp bộ lọc hiện tại."
                        : "No orders match the current filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* STEP 3 LIVE STREAMING PROGRESS CARD (SSE REAL-TIME TOOL CALLS) */}
      {investigateMutation.isPending && activeOrderId ? (
        <section
          ref={aiPanelRef}
          className="section-block"
          aria-live="polite"
          aria-label={
            vi
              ? "Trợ lý AI đang kiểm tra trực tiếp từng nguồn chứng từ"
              : "AI Assistant inspecting record sources live"
          }
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="meta-tag">
              {vi ? "Bước 3 · Trợ lý AI (Trực tiếp)" : "Step 3 · AI Assistant (Live)"}
            </span>
            <h2 className="section-title mono" translate="no">
              {activeOrderId}
            </h2>
            <span className="meta-tag">
              {vi
                ? `Đã mở ${streamSteps.length}/8 nguồn chứng từ`
                : `Opened ${streamSteps.length}/8 sources`}
            </span>
          </div>
          <div className="banner" role="status">
            <span>
              {streamStageMsg ??
                (vi ? "Trợ lý AI đang tra cứu chứng từ…" : "AI Assistant is reading records…")}
            </span>
          </div>
          {streamSteps.length > 0 ? (
            <div className="trace-list">
              {streamSteps.map((step) => {
                const friendlyTitle = TOOL_LABEL[locale][step.tool_name] ?? step.tool_name;
                return (
                  <div
                    key={`stream-${step.step}-${step.tool_name}`}
                    className="trace-item"
                    style={{
                      padding: "8px 12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <strong style={{ fontSize: 12.5 }}>
                        {step.step}. {friendlyTitle}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--fg-secondary)" }}>
                        {trToolStepSummary(step.tool_name, step.summary, step.cited_records, locale)}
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
                      {vi ? "Đã xem" : "Checked"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* STEP 3 & STEP 4: INLINE AI CHECK + HUMAN APPROVAL */}
      {investigation && !investigateMutation.isPending ? (
        <section
          ref={aiPanelRef}
          className="section-block"
          aria-label={
            vi
              ? "Bước 3 và Bước 4 · Trợ lý AI kiểm tra chứng từ và gửi người duyệt"
              : "Step 3 & Step 4 · AI record inspection and human approval"
          }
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
              <span className="meta-tag">
                {vi ? "Bước 3 · Trợ lý AI" : "Step 3 · AI Assistant"}
              </span>
              <h2 className="section-title mono" translate="no">
                {investigation.order_id}
              </h2>
              <PriorityBadge
                priority={investigation.priority}
                rootCauseCode={investigation.root_cause_code}
                label={vi ? investigation.root_cause_name_vi : undefined}
              />
              <span
                className="meta-tag"
                title={
                  investigation.ai_mode === "live_tool_calling"
                    ? `${vi ? "Mô hình" : "Model"}: ${investigation.llm_metadata.model}`
                    : vi
                      ? "Chế độ kiểm tra nội bộ"
                      : "Built-in inspection mode"
                }
              >
                {investigation.ai_mode === "live_tool_calling"
                  ? vi
                    ? "AI đang hoạt động"
                    : "Live AI active"
                  : vi
                    ? "Chế độ nội bộ (chưa gắn API)"
                    : "Built-in mode (no API key)"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm btn-has-icon"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("revguard:close-assistant"));
                  setDrawerOrderId(investigation.order_id);
                }}
              >
                <ArrowUpRight size={13} aria-hidden="true" />
                {vi ? "Xem hành trình tiền & Tải hồ sơ" : "5-Stage Timeline & Evidence Pack"}
              </button>
            </div>
          </div>

          {investigation.llm_metadata.fallback_reason ? (
            <div className="banner" role="status">
              <span>
                {vi
                  ? `Kết nối AI bên ngoài phản hồi chậm (${investigation.llm_metadata.fallback_reason}). Hệ thống tự chuyển sang chế độ nội bộ để trả kết quả ngay.`
                  : `External AI responded slowly (${investigation.llm_metadata.fallback_reason}). Automatically switched to built-in mode.`}
              </span>
            </div>
          ) : null}

          {(investigation.guardrail_interventions_count ?? 0) > 0 &&
          investigation.guardrail_checks ? (
            <div className="banner" role="status">
              <span>
                <strong>
                  {vi ? "Chốt an toàn đã can thiệp:" : "Safety guardrail intervened:"}
                </strong>{" "}
                {investigation.guardrail_checks
                  .filter((g) => g.status === "intervened")
                  .map((g) => `[${g.id}] ${trGuardrailDetail(g.id, g.detail_vi, undefined, locale)}`)
                  .join(" ")}
              </span>
            </div>
          ) : null}

          {investigation.chargeback_tracking ? (
            <div className="banner error" role="alert" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <AlertTriangle size={15} aria-hidden="true" />
                <strong>
                  {vi ? "Hạn tranh chấp thẻ (Chargeback · " : "Card Chargeback Deadline ("}
                  {investigation.chargeback_tracking.statement_line_id})
                </strong>
                <span className="meta-tag mono">
                  {investigation.chargeback_tracking.response_deadline}
                </span>
              </div>
              <span style={{ fontSize: 12 }}>
                {trRequiredDocuments(
                  investigation.chargeback_tracking.required_documents,
                  locale,
                ).join("; ")}
              </span>
            </div>
          ) : null}

          {/* Compact Inline Follow-Up Q&A */}
          <form
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              alignItems: "center",
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!followUpQuestion.trim()) return;
              void handleRunAgentOnOrder(
                investigation.order_id,
                investigation.merchant_id,
                false,
                followUpQuestion.trim(),
              );
            }}
          >
            <label
              htmlFor="step3-followup-input"
              style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-secondary)", flexShrink: 0 }}
            >
              {vi ? "Hỏi thêm:" : "Follow-up:"}
            </label>
            <input
              id="step3-followup-input"
              type="text"
              className="input"
              style={{ flex: "1 1 240px", height: 32, fontSize: 12.5 }}
              value={followUpQuestion}
              onChange={(e) => setFollowUpQuestion(e.target.value)}
              placeholder={
                vi
                  ? `Hỏi thêm về đơn ${investigation.order_id}…`
                  : `Ask a follow-up question on ${investigation.order_id}…`
              }
            />
            <button
              type="submit"
              className="btn btn-sm btn-primary btn-has-icon"
              disabled={investigateMutation.isPending || !followUpQuestion.trim()}
            >
              <Bot size={13} aria-hidden="true" />
              {investigateMutation.isPending
                ? vi
                  ? "Đang trả lời…"
                  : "Answering…"
                : vi
                  ? "Hỏi AI"
                  : "Ask AI"}
            </button>
          </form>

          <div className="split-grid">
            {/* LEFT: Clean single-line AI inspection checklist */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <h3 className="section-title">
                {vi
                  ? `Chứng từ đã đối chiếu (${investigation.tool_trace.length})`
                  : `Records Inspected (${investigation.tool_trace.length})`}
              </h3>
              <div className="trace-list">
                {investigation.tool_trace.map((step) => {
                  const isOpen = expandedTraceStep === step.step;
                  const friendlyTitle = TOOL_LABEL[locale][step.tool_name] ?? step.tool_name;
                  return (
                    <div key={`${step.step}-${step.tool_name}`} className="trace-item">
                      <button
                        type="button"
                        className="trace-summary-btn"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedTraceStep(isOpen ? null : step.step)}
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
                          {vi ? "Đã xem" : "Checked"}
                        </span>
                      </button>
                      {isOpen ? (
                        <div style={{ padding: "0 12px 10px 32px" }}>
                          <div style={{ fontSize: 12, color: "var(--fg-secondary)", marginBottom: 6 }}>
                            {trToolStepSummary(
                              step.tool_name,
                              step.summary,
                              step.cited_records,
                              locale,
                            )}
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

            {/* RIGHT: Concise Verdict + Draft + Step 4 CTA */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              <h3 className="section-title">
                {vi ? "Kết luận & Phê duyệt" : "Verdict & Approval"}
              </h3>

              {(() => {
                const invCopy = trInvestigationCopy(investigation, locale);
                return (
                  <>
                    <div className="banner">
                      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                        <strong>{invCopy.summary}</strong>
                        <span
                          style={{ fontSize: 12.5, color: "var(--brand-primary)", fontWeight: 600 }}
                        >
                          {invCopy.action}
                        </span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                          <span className="meta-tag">
                            {vi ? "Bộ phận phụ trách:" : "Owner:"}{" "}
                            <strong>{trOwner(investigation.default_owner_vi, locale)}</strong>
                          </span>
                          {investigation.is_exception ? (
                            <span className="meta-tag">
                              {investigation.requires_two_approvers
                                ? vi
                                  ? "2 cấp duyệt"
                                  : "2 approvers"
                                : vi
                                  ? "1 cấp duyệt"
                                  : "1 approver"}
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
                            {vi ? "Thư đối soát đối tác" : "Partner claim draft"}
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
                            {copiedClaim ? (vi ? "Đã chép" : "Copied") : vi ? "Sao chép" : "Copy"}
                          </button>
                        </div>
                        <pre className="code-box" style={{ maxHeight: 150 }}>
                          {cleanEmDash(invCopy.claimDraft)}
                        </pre>
                      </div>
                    ) : null}
                  </>
                );
              })()}

              {!investigation.is_exception ? (
                <div className="step4-box step4-box--locked">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Lock size={15} color="var(--brand-primary)" aria-hidden="true" />
                    <strong>
                      {vi
                        ? "Chưa cần khiếu nại · Đang trong hạn hợp đồng"
                        : "No claim needed · Within contract SLA"}
                    </strong>
                  </div>
                  <button type="button" className="btn btn-has-icon" disabled>
                    <Lock size={14} aria-hidden="true" />
                    {t("drawerNoActionLocked")}
                  </button>
                </div>
              ) : createdApproval && createdApproval.orderId === investigation.order_id ? (
                <div className="step4-box step4-box--done" role="status">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <CheckCircle2 size={16} color="var(--brand-primary)" aria-hidden="true" />
                    <strong>
                      {vi ? "Bước 4: Đã tạo phiếu duyệt" : "Step 4: Approval ticket created"}{" "}
                      <span className="mono" translate="no">
                        {createdApproval.approvalId}
                      </span>
                    </strong>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link to="/approvals" className="btn btn-primary btn-sm btn-has-icon">
                      {vi ? "Mở Duyệt xử lý" : "Open Approvals"}
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                    <Link to="/governance" className="btn btn-sm btn-has-icon">
                      {vi ? "Lịch sử thao tác" : "Activity History"}
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="step4-box">
                  <button
                    type="button"
                    className="btn btn-primary btn-has-icon"
                    disabled={createApprovalMutation.isPending}
                    onClick={() => void handleSubmitStep4Approval()}
                  >
                    <Send size={14} aria-hidden="true" />
                    {createApprovalMutation.isPending
                      ? vi
                        ? "Đang gửi phiếu duyệt…"
                        : "Submitting ticket…"
                      : investigation.requires_two_approvers
                        ? vi
                          ? "Bước 4: Gửi người duyệt (cần 2 người ký)"
                          : "Step 4: Send for Approval (2 signers)"
                        : vi
                          ? "Bước 4: Gửi người duyệt"
                          : "Step 4: Send for Approval"}
                  </button>
                </div>
              )}
            </div>
          </div>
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

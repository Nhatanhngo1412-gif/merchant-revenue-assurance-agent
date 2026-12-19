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
  Lock,
  Play,
  RotateCcw,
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
import {
  parseSpreadsheetPreview,
  SpreadsheetPreviewResult,
} from "../../../shared/files/spreadsheetPreview";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { useAgentSpec } from "../../agent-settings/hooks";
import { getSampleCsvUrl, getSampleXlsxUrl } from "../../ingest/api";
import { useUploadBatchMutation } from "../../ingest/hooks";
import { IngestBatchResponse } from "../../ingest/types";
import { InvestigationDrawer } from "../../investigation/components/InvestigationDrawer";
import { useInvestigateOrderMutation } from "../../investigation/hooks";
import { InvestigationPayload } from "../../investigation/types";
import { LedgerOrderRow } from "../types";

interface CreatedApprovalCard {
  approvalId: string;
  orderId: string;
  status: string;
  requiredApprovers: number;
}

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

export function GuidedExcelWorkbench() {
  const { locale } = useI18n();
  const { session, switchRole } = useSession();
  const { llmConfig, isLiveConfigured } = useAgentConfig();
  const agentSpecQuery = useAgentSpec();
  const serverHasKey = Boolean(agentSpecQuery.data?.model_parameters?.has_api_key);
  const effectiveLive = isLiveConfigured || serverHasKey;
  const activeModelName = isLiveConfigured
    ? llmConfig.model
    : String(agentSpecQuery.data?.model_parameters?.active_model || llmConfig.model);
  const canUpload = session.role === "merchant_accountant" || session.role === "merchant_owner";

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadMutation = useUploadBatchMutation(session.merchantId);
  const investigateMutation = useInvestigateOrderMutation(session.merchantId);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SpreadsheetPreviewResult | null>(null);
  const [batchResult, setBatchResult] = useState<IngestBatchResponse | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [investigation, setInvestigation] = useState<InvestigationPayload | null>(null);
  const [createdApproval, setCreatedApproval] = useState<CreatedApprovalCard | null>(null);
  const [expandedTraceStep, setExpandedTraceStep] = useState<number | null>(null);
  const [copiedClaim, setCopiedClaim] = useState(false);
  const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentStage = useMemo<1 | 2 | 3 | 4>(() => {
    if (createdApproval) return 4;
    if (investigation) return 3;
    if (batchResult) return 2;
    return 1;
  }, [batchResult, createdApproval, investigation]);

  const batchMetrics = useMemo(() => {
    if (!batchResult) {
      return {
        totalOrders: 0,
        expectedNet: 0,
        actualReceived: 0,
        exposureAbs: 0,
        exceptions: 0,
        cleanOrWait: 0,
      };
    }
    let expectedNet = 0;
    let actualReceived = 0;
    for (const o of batchResult.orders) {
      expectedNet += o.contractual_net_vnd;
      actualReceived += o.actual_received_vnd;
    }
    return {
      totalOrders: batchResult.ingested_count,
      expectedNet,
      actualReceived,
      exposureAbs: batchResult.total_exposure_vnd,
      exceptions: batchResult.exception_count,
      cleanOrWait: batchResult.clean_or_wait_count,
    };
  }, [batchResult]);

  const handleResetToBlank = () => {
    setSelectedFile(null);
    setPreview(null);
    setBatchResult(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);
    setExpandedTraceStep(null);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSelectFile = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setBatchResult(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);
    setSelectedFile(file);

    try {
      const parsed = await parseSpreadsheetPreview(file);
      if (parsed.rows.length === 0) {
        setPreview(null);
        setErrorMsg("File vừa chọn chưa có dòng đơn hàng nào. Bạn kiểm tra lại dòng tiêu đề nhé.");
        return;
      }
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không đọc được file này. Hệ thống chỉ nhận file Excel (.xlsx) hoặc CSV.",
      );
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    void handleSelectFile(dropped);
  };

  const handleRunDeterministicRules = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    setActiveOrderId(null);
    setInvestigation(null);
    setCreatedApproval(null);

    try {
      const res = await uploadMutation.mutateAsync(selectedFile);
      setBatchResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Chưa tính đối soát được cho file này. Bạn thử lại hoặc kiểm tra kết nối máy chủ.",
      );
    }
  };

  const handleRunAgentOnOrder = async (order: LedgerOrderRow, createProposal = false) => {
    setErrorMsg(null);
    setActiveOrderId(order.order_id);
    if (!createProposal) {
      setCreatedApproval(null);
    }
    try {
      const res = await investigateMutation.mutateAsync({
        merchantId: session.merchantId,
        orderId: order.order_id,
        createProposal,
      });
      setInvestigation(res.investigation);
      setExpandedTraceStep(null);
      if (createProposal && res.approval && typeof res.approval === "object") {
        const ap = res.approval as Record<string, unknown>;
        setCreatedApproval({
          approvalId: String(ap.approval_id ?? "APR-NEW"),
          orderId: order.order_id,
          status: String(ap.status ?? "PENDING"),
          requiredApprovers: Number(ap.required_approvers ?? (order.requires_two_approvers ? 2 : 1)),
        });
      }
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
      // Ignore clipboard restrictions in non-HTTPS sandboxes
    }
  };

  const activeOrderRow = useMemo(
    () => batchResult?.orders.find((o) => o.order_id === activeOrderId) ?? null,
    [activeOrderId, batchResult],
  );

  const stepsMeta = [
    {
      num: 1,
      title: "Tải bảng kê",
      desc: preview ? `Đã đọc ${preview.rows.length} đơn` : "Chưa có đơn hàng",
      done: Boolean(batchResult),
      active: currentStage === 1,
    },
    {
      num: 2,
      title: "Tính tiền & soát lệch",
      desc: batchResult
        ? `${batchResult.exception_count} đơn lệch · ${batchResult.clean_or_wait_count} ổn định`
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
      desc: createdApproval
        ? `Phiếu ${createdApproval.approvalId}`
        : "Cần 1–2 người duyệt",
      done: Boolean(createdApproval),
      active: currentStage === 4,
    },
  ];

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
          {selectedFile || batchResult ? (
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
          <div className="summary-value tabular">
            {batchResult ? batchMetrics.totalOrders : preview ? preview.rows.length : 0}
          </div>
          <div className="summary-meta">
            {batchResult
              ? `${batchMetrics.exceptions} đơn lệch · ${batchMetrics.cleanOrWait} ổn định`
              : preview
                ? "Mới đọc file, chưa đối soát"
                : "Chưa tải bảng kê nào"}
          </div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Đáng ra nhận theo hợp đồng</div>
          <div className="summary-value mono">{formatVnd(batchMetrics.expectedNet, locale)}</div>
          <div className="summary-meta">Tính bằng công thức cố định</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Thực nhận trên sao kê</div>
          <div className="summary-value mono">{formatVnd(batchMetrics.actualReceived, locale)}</div>
          <div className="summary-meta">Tiền đã về tài khoản cửa hàng</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Tiền đang chênh lệch</div>
          <div
            className="summary-value mono"
            style={{
              color: batchMetrics.exposureAbs > 0 ? "var(--prio-p0-fg)" : "var(--brand-primary)",
            }}
          >
            {formatVnd(batchMetrics.exposureAbs, locale)}
          </div>
          <div className="summary-meta">
            {createdApproval
              ? `Đã lập phiếu ${createdApproval.approvalId}`
              : investigation
                ? `AI đã xem ${investigation.readonly_tools_used} nguồn chứng từ`
                : "Chọn file để bắt đầu đối chiếu"}
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div className="banner error" role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {/* Hidden reusable file input */}
      <input
        ref={fileInputRef}
        id="guided-excel-input"
        type="file"
        className="sr-only"
        accept=".xlsx,.xlsm,.csv"
        aria-label="Chọn file bảng kê Excel hoặc CSV để bắt đầu đối soát"
        onChange={(e) => void handleSelectFile(e.target.files?.[0] ?? null)}
      />

      {/* STEP 0: EMPTY UPLOAD ZONE */}
      {!preview && !batchResult ? (
        <section
          className={`guided-dropzone${isDragging ? " is-dragging" : ""}`}
          aria-label="Khu vực tải file bảng kê Excel"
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
              Chưa có đơn hàng nào — Tải file Excel hoặc CSV lên để bắt đầu
            </h2>
            <p className="guided-dropzone-sub">
              Kéo thả bảng kê vào đây, hoặc tải sẵn file mẫu gồm 4 tình huống thường gặp: trễ tiền
              thu hộ, đơn sau 17h còn trong hạn, bị trừ phí vượt hợp đồng và đơn thu trùng tiền khách.
            </p>
          </div>

          <div className="guided-dropzone-actions">
            <button
              type="button"
              className="btn btn-primary btn-has-icon"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              Chọn file từ máy tính
            </button>

            <a className="btn btn-has-icon" href={getSampleXlsxUrl()} download>
              <Download size={14} aria-hidden="true" />
              Tải file Excel mẫu (.xlsx)
            </a>

            <a className="btn btn-ghost btn-has-icon" href={getSampleCsvUrl()} download>
              <Download size={14} aria-hidden="true" />
              Tải file CSV mẫu (.csv)
            </a>
          </div>
        </section>
      ) : null}

      {/* STEP 1: RAW SPREADSHEET PREVIEW */}
      {preview && !batchResult ? (
        <section className="ledger-sheet" aria-label="Bước 1 — Dữ liệu vừa đọc từ bảng kê">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                Bước 1 · {preview.fileType.toUpperCase()}
              </span>
              <strong>{preview.filename}</strong>
              <span className="meta-tag tabular">{preview.rows.length} đơn hàng</span>
              <span className="meta-tag">
                {preview.totalPiiMasked > 0
                  ? `Đã ẩn ${preview.totalPiiMasked} thông tin cá nhân`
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
                disabled={uploadMutation.isPending}
                onClick={() => void handleRunDeterministicRules()}
              >
                <Play size={14} aria-hidden="true" />
                {uploadMutation.isPending
                  ? "Đang tính tiền & soát lệch…"
                  : "Bước 2: Soát tiền theo hợp đồng"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>
                Vai trò hiện tại chỉ có quyền xem, chưa tải bảng kê cho cửa hàng được.
              </span>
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
              Dữ liệu vừa đọc từ bảng kê của cửa hàng{" "}
              <strong className="mono" translate="no">
                {session.merchantId}
              </strong>
              , chưa chạy đối soát. Bấm nút xanh để hệ thống tự tính phí theo hợp đồng và lọc ra
              những đơn đang lệch tiền.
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
                {preview.rows.map((row) => (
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

      {/* STEP 2: CONTRACT CALCULATION RESULTS */}
      {batchResult ? (
        <section className="ledger-sheet" aria-label="Bước 2 — Kết quả tính tiền theo hợp đồng">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                Bước 2 · {batchResult.batch_id}
              </span>
              <strong>{batchResult.filename}</strong>
              <span className="meta-tag">Tính đúng biểu phí hợp đồng · Mốc chốt 17:00</span>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Tải bảng kê khác
            </button>
          </div>

          <div className="guided-callout">
            <span>
              Đã tính xong số tiền đáng ra nhận theo hợp đồng, ngày nghỉ lễ và mốc 17:00 (không dùng
              AI tính toán). Bấm <strong>“Nhờ AI kiểm tra”</strong> ở từng dòng để trợ lý AI mở
              chứng từ và giải thích rõ nguyên nhân.
            </span>
          </div>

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
                {batchResult.orders.map((row) => {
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
                          onClick={() => void handleRunAgentOnOrder(row, false)}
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
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* STEP 3 & STEP 4: INLINE AI CHECK + HUMAN APPROVAL */}
      {investigation && activeOrderRow ? (
        <section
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

          {/* 5 Plain-Vietnamese Safety Checks */}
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
            {/* LEFT: Records opened by AI (Plain Vietnamese first, raw JSON hidden behind optional toggle) */}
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
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <strong>{investigation.summary_vi}</strong>
                  <span style={{ color: "var(--fg-secondary)" }}>{investigation.explanation_vi}</span>
                  <span style={{ fontSize: 12, color: "var(--brand-primary)", fontWeight: 600 }}>
                    Gợi ý xử lý: {investigation.recommended_action_vi}
                  </span>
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

              {/* STEP 4 ACTION / LOCK GATE */}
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
                    onClick={() => void handleRunAgentOnOrder(activeOrderRow, true)}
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

      <InvestigationDrawer
        merchantId={session.merchantId}
        orderId={drawerOrderId}
        onClose={() => setDrawerOrderId(null)}
      />
    </div>
  );
}

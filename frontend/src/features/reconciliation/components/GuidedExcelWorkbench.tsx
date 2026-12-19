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
  cod: "COD Giao vận",
  card: "Thẻ POS / Web",
  pos: "Thẻ POS / Web",
  ewallet: "Ví điện tử & QR cổng",
  vietqr: "VietQR & Chuyển khoản",
  qr: "VietQR & Chuyển khoản",
  marketplace: "Sàn TMĐT",
  shopee: "Sàn TMĐT",
  cash: "Tiền mặt",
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
  const [expandedTraceStep, setExpandedTraceStep] = useState<number | null>(1);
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
    setExpandedTraceStep(1);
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
        setErrorMsg("Tệp không có dòng dữ liệu giao dịch nào. Vui lòng kiểm tra lại dòng tiêu đề.");
        return;
      }
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể xem trước tệp tải lên. Kiểm tra định dạng .xlsx hoặc .csv.",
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
          : "Chạy Lõi Luật Cố định thất bại. Vui lòng kiểm tra kết nối máy chủ.",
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
      setExpandedTraceStep(res.investigation.tool_trace[0]?.step ?? 1);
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
          : "Không thể chạy AI Agent điều tra đơn hàng này.",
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
      title: "Nạp Excel thô",
      desc: preview ? `${preview.rows.length} dòng · Lọc PII` : "Web trắng (0 đơn)",
      done: Boolean(batchResult),
      active: currentStage === 1,
    },
    {
      num: 2,
      title: "Luật cố định (0% AI)",
      desc: batchResult
        ? `${batchResult.exception_count} lệch · ${batchResult.clean_or_wait_count} an toàn`
        : "Số nguyên VND",
      done: Boolean(investigation || createdApproval),
      active: currentStage === 2,
    },
    {
      num: 3,
      title: "AI Agent (8 Tools)",
      desc: investigation
        ? `${investigation.readonly_tools_used} tool · ${investigation.order_id}`
        : effectiveLive
          ? `Live · ${activeModelName.split("/").pop() ?? activeModelName}`
          : "8-Tool nội bộ",
      done: Boolean(createdApproval),
      active: currentStage === 3,
    },
    {
      num: 4,
      title: "Người duyệt & Audit",
      desc: createdApproval
        ? `${createdApproval.approvalId} (${createdApproval.requiredApprovers} cấp)`
        : "Duyệt 1–2 cấp",
      done: Boolean(createdApproval),
      active: currentStage === 4,
    },
  ];

  return (
    <div className="guided-workbench">
      {/* 4-Step Pipeline Stepper */}
      <ol className="guided-stepper" aria-label="Tiến trình vận hành 4 bước Web và AI Agent">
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

      {/* AI API Connection Slot Notice + Reset Action */}
      <div className="ai-slot-bar">
        <div className="ai-slot-info">
          <Bot size={15} color="var(--brand-primary)" style={{ flexShrink: 0 }} aria-hidden="true" />
          {effectiveLive ? (
            <span>
              <strong>AI API đang kết nối:</strong>{" "}
              <span className="mono" translate="no">
                {activeModelName}
              </span>{" "}
              (8 công cụ chỉ đọc, 0% can thiệp tính tiền).
            </span>
          ) : (
            <span>
              <strong>Đã chừa sẵn cổng API AI:</strong> Chưa gắn Key — đang chạy{" "}
              <strong>8-Tool Nội bộ</strong>, sẵn sàng cắm OpenAI / Gemini / Groq sau.
            </span>
          )}
        </div>
        <div className="ai-slot-actions">
          <Link to="/settings" className="btn btn-sm btn-has-icon">
            <Settings2 size={13} aria-hidden="true" />
            {effectiveLive ? "Đổi API AI" : "Cắm API Key AI sau"}
          </Link>
          {selectedFile || batchResult ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-has-icon"
              onClick={handleResetToBlank}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Làm mới về Web trắng
            </button>
          ) : null}
        </div>
      </div>

      {/* Live Session KPI Strip (starts at 0 orders on Blank Slate!) */}
      <section className="summary-strip" aria-label="Tổng hợp phiên đối soát Excel">
        <div className="summary-cell">
          <div className="summary-label">Đơn trong phiên</div>
          <div className="summary-value tabular">
            {batchResult ? batchMetrics.totalOrders : preview ? preview.rows.length : 0}
          </div>
          <div className="summary-meta">
            {batchResult
              ? `${batchMetrics.exceptions} ngoại lệ · ${batchMetrics.cleanOrWait} khớp/chờ`
              : preview
                ? "Chưa chạy Lõi Luật (chờ Bước 2)"
                : "Web trắng — chưa nạp bảng kê"}
          </div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Phải nhận theo HĐ</div>
          <div className="summary-value mono">
            {formatVnd(batchMetrics.expectedNet, locale)}
          </div>
          <div className="summary-meta">Tính bằng số nguyên VND (0% AI)</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Thực nhận sao kê</div>
          <div className="summary-value mono">
            {formatVnd(batchMetrics.actualReceived, locale)}
          </div>
          <div className="summary-meta">Đối chiếu dòng tiền ngân hàng</div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">Chênh lệch mở</div>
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
              ? `Đã trình duyệt ${createdApproval.approvalId}`
              : investigation
                ? `AI đã đọc ${investigation.readonly_tools_used} nguồn chứng từ`
                : "Sẵn sàng kiểm tra từng chặng"}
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
        aria-label="Chọn tệp bảng kê Excel hoặc CSV để bắt đầu đối soát"
        onChange={(e) => void handleSelectFile(e.target.files?.[0] ?? null)}
      />

      {/* STEP 0: BLANK SLATE UPLOAD ZONE */}
      {!preview && !batchResult ? (
        <section
          className={`guided-dropzone${isDragging ? " is-dragging" : ""}`}
          aria-label="Khu vực tải lên bảng kê Excel từ web trắng"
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
              Web trắng (0 đơn) — Tải tệp Excel / CSV lên để xem trình tự vận hành
            </h2>
            <p className="guided-dropzone-sub">
              Kéo thả tệp bảng kê vào đây hoặc tải ngay tệp mẫu 4 tình huống chuẩn BTC (COD quá hạn,
              sau 17:00 chờ về, vượt phí thẻ, thu trùng P0 cần duyệt 2 cấp).
            </p>
          </div>

          <div className="guided-dropzone-actions">
            <button
              type="button"
              className="btn btn-primary btn-has-icon"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              Chọn tệp Excel / CSV từ máy
            </button>

            <a className="btn btn-has-icon" href={getSampleXlsxUrl()} download>
              <Download size={14} aria-hidden="true" />
              Tải Excel mẫu 4 tình huống (.xlsx)
            </a>

            <a className="btn btn-ghost btn-has-icon" href={getSampleCsvUrl()} download>
              <Download size={14} aria-hidden="true" />
              Tải CSV mẫu (.csv)
            </a>
          </div>
        </section>
      ) : null}

      {/* STEP 1: RAW EXCEL PREVIEW (BEFORE RULES ENGINE) */}
      {preview && !batchResult ? (
        <section className="ledger-sheet" aria-label="Bước 1 — Dữ liệu thô đọc từ bảng kê">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                BƯỚC 1 · {preview.fileType.toUpperCase()}
              </span>
              <strong>{preview.filename}</strong>
              <span className="meta-tag tabular">{preview.rows.length} dòng thô</span>
              <span className="meta-tag">
                PII NĐ 13: {preview.totalPiiMasked > 0 ? `đã che ${preview.totalPiiMasked} trường` : "sạch"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Đổi tệp khác
              </button>
              <button
                type="button"
                className="btn btn-primary btn-has-icon"
                disabled={uploadMutation.isPending}
                onClick={() => void handleRunDeterministicRules()}
              >
                <Play size={14} aria-hidden="true" />
                {uploadMutation.isPending
                  ? "Đang chạy Lõi Luật cố định…"
                  : "Bước 2: Chạy Lõi Luật Cố định (0% AI tính tiền)"}
              </button>
            </div>
          </div>

          {!canUpload ? (
            <div className="banner error" role="alert" style={{ margin: "10px 14px 0" }}>
              <span>
                Vai trò hiện tại chỉ có quyền xem, không được nạp tệp giao dịch cho cửa hàng.
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => switchRole("merchant_accountant")}
              >
                Chuyển sang Kế toán cửa hàng
              </button>
            </div>
          ) : null}

          <div className="guided-callout">
            <span>
              <strong>Chưa đối soát:</strong> Hệ thống mới đọc dữ liệu thô từ bảng kê của cửa hàng{" "}
              <strong className="mono" translate="no">
                {session.merchantId}
              </strong>
              . Bấm nút xanh phía trên để Lõi Luật Cố định tính phí hợp đồng bằng số nguyên VND và tách
              đơn ngoại lệ.
            </span>
          </div>

          <div className="table-scroll" role="region" aria-label="Bảng dữ liệu thô đọc từ tệp" tabIndex={0}>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Kênh & Đối tác</th>
                  <th scope="col">Thời gian đơn</th>
                  <th scope="col" className="num">
                    Giá trị đơn
                  </th>
                  <th scope="col" className="num">
                    Thực nhận sao kê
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
                      <span className="meta-tag">Chờ Lõi Luật</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* STEP 2: DETERMINISTIC RULES ENGINE VERDICT TABLE */}
      {batchResult ? (
        <section className="ledger-sheet" aria-label="Bước 2 — Kết quả Lõi Luật Cố định">
          <div className="ledger-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="meta-tag mono" translate="no">
                BƯỚC 2 · {batchResult.batch_id}
              </span>
              <strong>{batchResult.filename}</strong>
              <span className="meta-tag">0% AI tính tiền · Số nguyên VND · Cut-off 17:00</span>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Nạp tệp mới
            </button>
          </div>

          <div className="guided-callout">
            <span>
              <strong>Lõi Luật Cố định hoàn tất:</strong> Đã áp biểu phí hợp đồng + ngày lễ VN 2026 +
              giờ cắt 17:00 để phân loại P0–P4. Bấm <strong>“Bước 3: Chạy AI Agent”</strong> trên từng
              đơn để xem AI tự gọi 8 công cụ chỉ đọc giải trình chứng từ.
            </span>
          </div>

          <div
            className="table-scroll"
            role="region"
            aria-label="Bảng kết quả đối soát Lõi Luật Cố định"
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Kênh & Hạn SLA</th>
                  <th scope="col">Phân loại Luật (P0–P4)</th>
                  <th scope="col" className="num">
                    Phải nhận HĐ
                  </th>
                  <th scope="col" className="num">
                    Thực nhận
                  </th>
                  <th scope="col" className="num">
                    Chênh lệch
                  </th>
                  <th scope="col" className="num">
                    Bước 3: AI Agent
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
                            Hạn SLA: {row.expected_payout_date ?? "—"}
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
                            <span className="meta-tag">2 cấp</span>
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
                            isSelected || row.priority === "P0" ? " btn-primary" : ""
                          }`}
                          disabled={investigateMutation.isPending}
                          onClick={() => void handleRunAgentOnOrder(row, false)}
                        >
                          <Bot size={13} aria-hidden="true" />
                          {isRunningThis
                            ? "Đang gọi 8 tools…"
                            : row.is_exception
                              ? "Chạy AI Agent"
                              : "Kiểm tra & Khóa chờ"}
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

      {/* STEP 3 & STEP 4: INLINE AI AGENT 8-TOOL TRACE + HUMAN MAKER-CHECKER */}
      {investigation && activeOrderRow ? (
        <section
          className="section-block"
          aria-label="Bước 3 và Bước 4 — AI Agent Điều tra 8 Công cụ và Phê duyệt con người"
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
              <span className="meta-tag mono" translate="no">
                BƯỚC 3 · AI AGENT
              </span>
              <h2 className="section-title mono" translate="no">
                {investigation.order_id}
              </h2>
              <PriorityBadge
                priority={investigation.priority}
                rootCauseCode={investigation.root_cause_code}
                label={investigation.root_cause_name_vi}
              />
              <span className="meta-tag mono" translate="no">
                {investigation.ai_mode === "live_tool_calling"
                  ? `LIVE API · ${investigation.llm_metadata.model}`
                  : "8-TOOL NỘI BỘ (CHƯA GẮN API AI)"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm btn-has-icon"
                onClick={() => setDrawerOrderId(investigation.order_id)}
              >
                <ArrowUpRight size={13} aria-hidden="true" />
                Xem 5 chặng & Evidence JSON
              </button>
            </div>
          </div>

          {/* 5 AI Safety Guardrails */}
          <div className="guardrail-pills" aria-label="5 hàng rào an toàn của AI Agent">
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              0% AI tính tiền
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              {investigation.readonly_tools_used} công cụ chỉ đọc · 0 ghi
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Che PII NĐ 13/2023
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Khớp {investigation.cited_evidence_ids.length} mã chứng từ
            </span>
            <span className="guardrail-pill">
              <ShieldCheck size={13} aria-hidden="true" />
              Chờ con người duyệt
            </span>
          </div>

          <div className="split-grid">
            {/* LEFT: 8-Tool Read-Only Trace */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <h3 className="section-title">
                Nhật ký AI đọc chứng từ ({investigation.tool_trace.length} lượt gọi READ_ONLY)
              </h3>
              <div className="trace-list">
                {investigation.tool_trace.map((step) => {
                  const isOpen = expandedTraceStep === step.step;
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
                          <code className="mono" style={{ fontWeight: 600 }} translate="no">
                            #{step.step} {step.tool_name}
                          </code>
                        </span>
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                          {step.duration_ms}ms
                        </span>
                      </button>
                      {isOpen ? (
                        <div style={{ padding: "0 12px 10px 32px" }}>
                          <div style={{ fontSize: 12, color: "var(--fg-secondary)", marginBottom: 6 }}>
                            {step.summary}
                            {step.cited_records.length > 0 ? (
                              <>
                                {" "}
                                ·{" "}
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

            {/* RIGHT: Explanation + Claim Draft + Step 4 Human Approval Gate */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              <h3 className="section-title">Kết luận đối soát & Bước 4 (Con người phê duyệt)</h3>

              <div className="banner">
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <strong>{investigation.summary_vi}</strong>
                  <span style={{ color: "var(--fg-secondary)" }}>{investigation.explanation_vi}</span>
                  <span style={{ fontSize: 12, color: "var(--brand-primary)", fontWeight: 600 }}>
                    Hành động đề xuất: {investigation.recommended_action_vi}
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
                    <span className="field-label">Dự thảo gửi đối tác (AI soạn — chưa tự gửi)</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-has-icon"
                      onClick={() => void handleCopyClaim()}
                    >
                      {copiedClaim ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                      {copiedClaim ? "Đã chép" : "Sao chép mẫu"}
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
                    <strong>Chặn khiếu nại giả (BR-05 · NO ACTION / WAIT)</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    Đơn này khớp hợp đồng hoặc còn trong hạn SLA (sau giờ cut-off 17:00). Hệ thống khóa
                    nút trình duyệt để tránh gửi khiếu nại sai tới đối tác.
                  </p>
                  <button type="button" className="btn btn-has-icon" disabled>
                    <Lock size={14} aria-hidden="true" />
                    P4 trong hạn — Khóa khiếu nại giả
                  </button>
                </div>
              ) : createdApproval && createdApproval.orderId === investigation.order_id ? (
                <div className="step4-box step4-box--done" role="status">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <CheckCircle2 size={16} color="var(--brand-primary)" aria-hidden="true" />
                    <strong>
                      Bước 4 đã tạo hồ sơ{" "}
                      <span className="mono" translate="no">
                        {createdApproval.approvalId}
                      </span>
                    </strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    {createdApproval.requiredApprovers >= 2
                      ? "Hồ sơ yêu cầu Phê duyệt 2 cấp bắt buộc (Kế toán L1 lập + Chủ cửa hàng L2 duyệt, tự chặn tự duyệt HTTP 409) và đã ghi Audit Log bất biến."
                      : "Hồ sơ đã vào hàng chờ Phê duyệt 1 cấp và đã ghi Nhật ký Kiểm toán bất biến."}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link to="/approvals" className="btn btn-primary btn-sm btn-has-icon">
                      Mở hàng chờ Phê duyệt
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                    <Link to="/governance" className="btn btn-sm btn-has-icon">
                      Xem Nhật ký Audit Log
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="step4-box">
                  <div style={{ fontSize: 12.5, color: "var(--fg-secondary)" }}>
                    <strong>Bước 4 — Chờ quyết định của con người:</strong>{" "}
                    {investigation.requires_two_approvers
                      ? "Đơn thuộc mức P0 hoặc trên 1.000.000 ₫ — bắt buộc duyệt 2 cấp (Kế toán L1 + Chủ cửa hàng L2)."
                      : "Đơn ngoại lệ hợp lệ — trình Kế toán duyệt và đính kèm chứng từ xử lý."}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-has-icon"
                    disabled={investigateMutation.isPending}
                    onClick={() => void handleRunAgentOnOrder(activeOrderRow, true)}
                  >
                    <Send size={14} aria-hidden="true" />
                    {investigateMutation.isPending
                      ? "Đang gửi hàng chờ duyệt…"
                      : investigation.requires_two_approvers
                        ? "Bước 4: Trình duyệt Maker-Checker (2 cấp bắt buộc)"
                        : "Bước 4: Trình duyệt Maker-Checker"}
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

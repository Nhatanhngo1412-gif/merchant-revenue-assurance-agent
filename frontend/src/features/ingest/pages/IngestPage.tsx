import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { useSession } from "../../../providers/SessionProvider";
import { formatSignedExposureVnd, formatVnd } from "../../../shared/format/vnd";
import { ApiClientError } from "../../../shared/http/apiClient";
import { PriorityBadge } from "../../../shared/ui/PriorityBadge";
import { getSampleCsvUrl } from "../api";
import { useUploadBatchMutation } from "../hooks";
import { IngestBatchResponse } from "../types";

export function IngestPage() {
  const { locale, t } = useI18n();
  const { session } = useSession();
  const uploadMutation = useUploadBatchMutation(session.merchantId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [result, setResult] = useState<IngestBatchResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUpload = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    try {
      const res = await uploadMutation.mutateAsync(selectedFile);
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Tải tệp thất bại.");
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("ingestTitle")}</h1>
          <span className="meta-tag">.csv · .xlsx</span>
        </div>
        <a className="btn btn-sm btn-has-icon" href={getSampleCsvUrl()} download>
          <Download size={13} aria-hidden="true" />
          Tải CSV mẫu
        </a>
      </div>

      {errorMsg ? (
        <div className="banner error" role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section className="section-block">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <label
            htmlFor="batch-file-picker"
            className={`file-dropzone${selectedFile ? " has-file" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileSpreadsheet
                size={18}
                color="var(--brand-primary)"
                style={{ flexShrink: 0 }}
                aria-hidden="true"
              />
              <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <strong style={{ fontSize: 13 }}>
                  {selectedFile ? selectedFile.name : "Chọn tệp bảng kê giao dịch (.csv, .xlsx)"}
                </strong>
                <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                  {selectedFile
                    ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB · Sẵn sàng đối soát`
                    : "Tự động tính phí nguyên VND, lịch lễ 2026 & giờ cut-off 17:00"}
                </span>
              </span>
            </span>
            <span className="btn btn-sm">Chọn tệp</span>
            <input
              id="batch-file-picker"
              type="file"
              className="sr-only"
              accept=".csv,.xlsx,.xlsm"
              aria-label="Chọn file CSV hoặc Excel"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <button
            type="button"
            className="btn btn-primary btn-has-icon"
            disabled={!selectedFile || uploadMutation.isPending}
            onClick={() => void handleUpload()}
          >
            <Upload size={14} aria-hidden="true" />
            {uploadMutation.isPending ? "Đang đối soát…" : "Đối soát ngay"}
          </button>
        </div>
      </section>

      {result ? (
        <section className="ledger-sheet">
          <div className="ledger-toolbar">
            <strong>
              Lô <span className="mono" translate="no">{result.batch_id}</span> ·{" "}
              {result.ingested_count} đơn · Chênh lệch {formatVnd(result.total_exposure_vnd, locale)}
            </strong>
          </div>
          <div
            className="table-scroll"
            role="region"
            aria-label="Kết quả đối soát lô tải lên"
            tabIndex={0}
          >
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Đối tác</th>
                  <th scope="col">Phân loại</th>
                  <th scope="col" className="num">
                    Phải nhận
                  </th>
                  <th scope="col" className="num">
                    Thực nhận
                  </th>
                  <th scope="col" className="num">
                    Chênh lệch
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.orders.map((o) => (
                  <tr key={o.order_id}>
                    <td className="mono" translate="no" style={{ fontWeight: 600 }}>
                      {o.order_id}
                    </td>
                    <td>{o.provider_code}</td>
                    <td>
                      <PriorityBadge
                        priority={o.priority}
                        rootCauseCode={o.root_cause_code}
                        label={o.root_cause_name_vi}
                      />
                    </td>
                    <td className="num mono">{formatVnd(o.contractual_net_vnd, locale)}</td>
                    <td className="num mono">{formatVnd(o.actual_received_vnd, locale)}</td>
                    <td className="num mono" style={{ fontWeight: 600 }}>
                      {formatSignedExposureVnd(o.open_exposure_vnd, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}

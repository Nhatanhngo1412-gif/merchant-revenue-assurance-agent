import { Download, Upload } from "lucide-react";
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
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Tải tệp thất bại.",
      );
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("ingestTitle")}</h1>
          <p className="page-subtitle">{t("ingestSubtitle")}</p>
        </div>
        <a className="btn btn-sm btn-has-icon" href={getSampleCsvUrl()} download>
          <Download size={14} aria-hidden="true" />
          Tải file CSV mẫu (có ca sau 17:00 Cut-off)
        </a>
      </div>

      {errorMsg ? (
        <div className="banner error" role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section className="section-block">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <input
            type="file"
            accept=".csv,.xlsx,.xlsm"
            aria-label="Chọn file CSV hoặc Excel"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            className="btn btn-primary btn-has-icon"
            disabled={!selectedFile || uploadMutation.isPending}
            onClick={() => void handleUpload()}
          >
            <Upload size={14} aria-hidden="true" />
            {uploadMutation.isPending ? "Đang đối soát lô tải lên…" : "Tải lên & Đối soát ngay"}
          </button>
        </div>
      </section>

      {result ? (
        <section className="ledger-sheet">
          <div className="ledger-toolbar">
            <strong>
              Kết quả lô <span className="mono" translate="no">{result.batch_id}</span> ({result.filename}) ·{" "}
              {result.ingested_count} đơn · Rủi ro mở {formatVnd(result.total_exposure_vnd, locale)}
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
                  <th scope="col">Kênh</th>
                  <th scope="col">Phân loại & Ưu tiên</th>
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
                      <PriorityBadge priority={o.priority} label={o.root_cause_name_vi} />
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

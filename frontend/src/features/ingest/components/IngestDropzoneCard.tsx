import { Download, FileSpreadsheet, FolderOpen, Play, Upload } from "lucide-react";
import { DragEvent, useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import { getSampleXlsxUrl } from "../api";

interface IngestDropzoneCardProps {
  onPickFolder: () => void;
  onPickFiles: () => void;
  onDropFiles: (files: FileList) => void;
  onOpenSeededDemo?: () => void;
  seededOrdersCount?: number;
}

export function IngestDropzoneCard({
  onPickFolder,
  onPickFiles,
  onDropFiles,
  onOpenSeededDemo,
  seededOrdersCount,
}: IngestDropzoneCardProps) {
  const { locale } = useI18n();
  const vi = locale === "vi";
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    onDropFiles(e.dataTransfer.files);
  };

  return (
    <section
      className={`guided-dropzone${isDragging ? " is-dragging" : ""}`}
      aria-label={
        vi
          ? "Khu vực tải thư mục dữ liệu BTC hoặc bảng kê Excel"
          : "Upload BTC dataset folder or Excel sales sheet"
      }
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
          {vi ? "Chưa có đơn hàng nào" : "No orders loaded yet"}
        </h2>
      </div>

      <div className="guided-dropzone-actions">
        {onOpenSeededDemo ? (
          <button
            type="button"
            className="btn btn-primary btn-has-icon"
            onClick={onOpenSeededDemo}
          >
            <Play size={14} aria-hidden="true" />
            {vi
              ? `Mở sổ mẫu BTC${seededOrdersCount ? ` (${seededOrdersCount} đơn)` : ""}`
              : `Open BTC Sample${seededOrdersCount ? ` (${seededOrdersCount} orders)` : ""}`}
          </button>
        ) : null}

        <button
          type="button"
          className={onOpenSeededDemo ? "btn btn-has-icon" : "btn btn-primary btn-has-icon"}
          onClick={onPickFolder}
        >
          <FolderOpen size={14} aria-hidden="true" />
          {vi ? "Chọn thư mục BTC" : "Select BTC Folder"}
        </button>

        <button type="button" className="btn btn-has-icon" onClick={onPickFiles}>
          <Upload size={14} aria-hidden="true" />
          {vi ? "Chọn Excel / CSV" : "Select Excel / CSV"}
        </button>

        <a className="btn btn-ghost btn-has-icon" href={getSampleXlsxUrl()} download>
          <Download size={14} aria-hidden="true" />
          {vi ? "Tải mẫu .xlsx" : "Sample .xlsx"}
        </a>
      </div>
    </section>
  );
}

import { Download, FileSpreadsheet, FolderOpen, Play, Upload } from "lucide-react";
import { DragEvent, useState } from "react";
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
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    onDropFiles(e.dataTransfer.files);
  };

  return (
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
          Mở ngay <strong>bộ dữ liệu mẫu BTC có sẵn (40 cửa hàng · 2.400 đơn)</strong> chỉ với 1 lần
          bấm, hoặc chọn thư mục <strong>ai-merchant-revenue-assurance</strong> / kéo thả file Excel
          của bạn vào đây.
        </p>
      </div>

      <div className="guided-dropzone-actions">
        {onOpenSeededDemo ? (
          <button
            type="button"
            className="btn btn-primary btn-has-icon"
            onClick={onOpenSeededDemo}
          >
            <Play size={14} aria-hidden="true" />
            Mở sổ mẫu BTC (40 cửa hàng{seededOrdersCount ? ` · ${seededOrdersCount} đơn shop này` : ""})
          </button>
        ) : null}

        <button
          type="button"
          className={onOpenSeededDemo ? "btn btn-has-icon" : "btn btn-primary btn-has-icon"}
          onClick={onPickFolder}
        >
          <FolderOpen size={14} aria-hidden="true" />
          Chọn thư mục dữ liệu BTC
        </button>

        <button type="button" className="btn btn-has-icon" onClick={onPickFiles}>
          <Upload size={14} aria-hidden="true" />
          Chọn file Excel / CSV / SQLite
        </button>

        <a className="btn btn-ghost btn-has-icon" href={getSampleXlsxUrl()} download>
          <Download size={14} aria-hidden="true" />
          Tải file Excel mẫu (.xlsx)
        </a>
      </div>
    </section>
  );
}

import { apiRequest, resolveApiUrl } from "../../shared/http/apiClient";
import {
  ClearUploadedOrdersResponseSchema,
  IngestBatchResponseSchema,
  IngestBundleResponseSchema,
} from "./types";

export function uploadOrdersBatch(merchantId: string, file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest(`/api/v1/merchants/${merchantId}/ingest`, IngestBatchResponseSchema, {
    method: "POST",
    formData,
  });
}

async function maybeGzipCsvFile(file: File): Promise<{ blob: Blob; filename: string }> {
  const lower = file.name.toLowerCase();
  if (
    !lower.endsWith(".csv") ||
    file.size < 2048 ||
    typeof CompressionStream === "undefined" ||
    typeof file.stream !== "function"
  ) {
    return { blob: file, filename: file.name };
  }
  try {
    const compressed = file.stream().pipeThrough(new CompressionStream("gzip"));
    const buf = await new Response(compressed).arrayBuffer();
    if (buf.byteLength > 0 && buf.byteLength < file.size) {
      return {
        blob: new Blob([buf], { type: "application/gzip" }),
        filename: `${file.name}.gz`,
      };
    }
  } catch {
    // Fall back silently to raw CSV if browser stream compression fails
  }
  return { blob: file, filename: file.name };
}

export async function uploadBtcDatasetBundle(merchantId: string, files: File[]) {
  const formData = new FormData();
  const prepared = await Promise.all(files.map((file) => maybeGzipCsvFile(file)));
  for (const item of prepared) {
    formData.append("files", item.blob, item.filename);
  }
  return apiRequest(`/api/v1/merchants/${merchantId}/ingest-bundle`, IngestBundleResponseSchema, {
    method: "POST",
    formData,
  });
}

export function clearUploadedTrialOrders(merchantId: string) {
  return apiRequest(
    `/api/v1/merchants/${merchantId}/uploaded-orders`,
    ClearUploadedOrdersResponseSchema,
    {
      method: "DELETE",
    },
  );
}

export function getSampleCsvUrl(): string {
  return resolveApiUrl("/api/v1/ingest/sample.csv");
}

export function getSampleXlsxUrl(): string {
  return resolveApiUrl("/api/v1/ingest/sample.xlsx");
}

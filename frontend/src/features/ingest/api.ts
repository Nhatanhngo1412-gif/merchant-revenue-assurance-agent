import { apiRequest, resolveApiUrl } from "../../shared/http/apiClient";
import { IngestBatchResponseSchema } from "./types";

export function uploadOrdersBatch(merchantId: string, file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest(`/api/v1/merchants/${merchantId}/ingest`, IngestBatchResponseSchema, {
    method: "POST",
    formData,
  });
}

export function getSampleCsvUrl(): string {
  return resolveApiUrl("/api/v1/ingest/sample.csv");
}

export function getSampleXlsxUrl(): string {
  return resolveApiUrl("/api/v1/ingest/sample.xlsx");
}

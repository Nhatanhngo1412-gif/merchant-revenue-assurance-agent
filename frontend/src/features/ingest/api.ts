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

export function uploadBtcDatasetBundle(merchantId: string, files: File[]) {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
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

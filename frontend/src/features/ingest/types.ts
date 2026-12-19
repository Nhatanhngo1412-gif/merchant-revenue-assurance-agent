import { z } from "zod";
import { LedgerOrderRowSchema, WorkspaceResponseSchema } from "../reconciliation/types";

export const IngestBatchResponseSchema = z.object({
  batch_id: z.string(),
  merchant_id: z.string(),
  filename: z.string(),
  ingested_count: z.number(),
  exception_count: z.number(),
  clean_or_wait_count: z.number(),
  total_exposure_vnd: z.number(),
  orders: z.array(LedgerOrderRowSchema),
});

export const BundleFileStatSchema = z.object({
  filename: z.string(),
  table: z.string(),
  rows: z.number(),
});

export const IngestBundleResponseSchema = z.object({
  batch_id: z.string(),
  mode: z.string(),
  files_received: z.array(z.string()),
  file_stats: z.array(BundleFileStatSchema),
  total_merchants: z.number(),
  total_orders: z.number(),
  total_exceptions: z.number(),
  merchant_id: z.string(),
  workspace: WorkspaceResponseSchema,
});

export const ClearUploadedOrdersResponseSchema = z.object({
  merchant_id: z.string(),
  removed_count: z.number(),
});

export type IngestBatchResponse = z.infer<typeof IngestBatchResponseSchema>;
export type IngestBundleResponse = z.infer<typeof IngestBundleResponseSchema>;
export type ClearUploadedOrdersResponse = z.infer<typeof ClearUploadedOrdersResponseSchema>;

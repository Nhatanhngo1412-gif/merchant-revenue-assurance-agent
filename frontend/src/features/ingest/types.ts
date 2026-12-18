import { z } from "zod";
import { LedgerOrderRowSchema } from "../reconciliation/types";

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

export type IngestBatchResponse = z.infer<typeof IngestBatchResponseSchema>;

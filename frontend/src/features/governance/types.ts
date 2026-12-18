import { z } from "zod";

export const ConsentRecordSchema = z.object({
  merchant_id: z.string(),
  scope: z.string(),
  granted: z.boolean(),
  granted_by: z.string(),
  updated_at: z.string(),
  revoked_at: z.string().nullable(),
});

export const ConsentListResponseSchema = z.object({
  merchant_id: z.string(),
  consents: z.array(ConsentRecordSchema),
});

export const ConsentUpdateResponseSchema = z.object({
  consent: ConsentRecordSchema,
});

export const AuditEventSchema = z.object({
  event_id: z.string(),
  merchant_id: z.string(),
  order_id: z.string().nullable(),
  actor: z.string(),
  action: z.string(),
  rule_version: z.string().nullable(),
  source_record_ids: z.array(z.string()),
  payload: z.record(z.unknown()),
  created_at: z.string(),
});

export const AuditEventsResponseSchema = z.object({
  merchant_id: z.string(),
  count: z.number(),
  events: z.array(AuditEventSchema),
});

export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;
export type AuditEvent = z.infer<typeof AuditEventSchema>;

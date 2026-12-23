import { z } from "zod";

export const ApprovalProposalSchema = z.object({
  proposal_id: z.string(),
  merchant_id: z.string(),
  order_id: z.string(),
  root_cause_code: z.string(),
  root_cause_name_vi: z.string().optional(),
  root_cause_name_en: z.string().optional(),
  priority: z.string(),
  amount_at_stake_vnd: z.number(),
  recommended_action: z.string(),
  recommended_action_en: z.string().optional(),
  required_approvers: z.number(),
  source_record_ids: z.array(z.string()),
});

export const ApprovalRecordSchema = z.object({
  approval_id: z.string(),
  proposal_id: z.string(),
  merchant_id: z.string(),
  order_id: z.string(),
  required_approvers: z.number(),
  approver_1: z.string().nullable(),
  approver_1_at: z.string().nullable(),
  approver_2: z.string().nullable(),
  approver_2_at: z.string().nullable(),
  status: z.string(),
  closure_proof_ref: z.string().nullable(),
  reject_reason: z.string().nullable().optional(),
  proposal: ApprovalProposalSchema,
  created_at: z.string(),
  updated_at: z.string(),
});

export const ApprovalsListResponseSchema = z.object({
  merchant_id: z.string(),
  count: z.number(),
  approvals: z.array(ApprovalRecordSchema),
});

export const ApprovalSingleResponseSchema = z.object({
  approval: ApprovalRecordSchema,
});

export type ApprovalRecord = z.infer<typeof ApprovalRecordSchema>;

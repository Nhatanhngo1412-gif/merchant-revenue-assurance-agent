import { z } from "zod";

export const ToolCallStepSchema = z.object({
  step: z.number(),
  tool_name: z.string(),
  mode: z.string(),
  arguments: z.record(z.unknown()),
  status: z.string(),
  duration_ms: z.number(),
  cited_records: z.array(z.string()),
  summary: z.string(),
  output_preview: z.record(z.unknown()),
});

export const GuardrailCheckSchema = z.object({
  id: z.string(),
  name_vi: z.string(),
  name_en: z.string().optional(),
  status: z.string(),
  detail_vi: z.string(),
  detail_en: z.string().optional(),
});

export const ChargebackTrackingSchema = z.object({
  statement_line_id: z.string(),
  debit_date: z.string(),
  response_deadline: z.string(),
  days_remaining: z.number(),
  is_overdue: z.boolean(),
  scheme_note: z.string(),
  scheme_note_en: z.string().optional(),
  required_documents: z.array(z.string()),
  required_documents_en: z.array(z.string()).optional(),
});

export const DoubleChargeBreakdownSchema = z.object({
  duplicate_charge_count: z.number(),
  customer_charged_total_vnd: z.number(),
  customer_refund_gross_vnd: z.number(),
  merchant_net_overcollected_vnd: z.number(),
  duplicate_gateway_fee_vnd: z.number(),
  provider_code: z.string(),
  fee_responsibility_note_vi: z.string(),
  fee_responsibility_note_en: z.string().optional(),
});

export const UnclearMatchDecisionSchema = z.object({
  selected_statement_line_id: z.string().nullable().optional(),
  candidate_amount_vnd: z.number(),
  candidate_booking_date: z.string(),
  candidate_sender_masked: z.string(),
  evidence_amount_vi: z.string(),
  evidence_amount_en: z.string().optional(),
  evidence_time_vi: z.string(),
  evidence_time_en: z.string().optional(),
  evidence_sender_vi: z.string(),
  evidence_sender_en: z.string().optional(),
  rationale_vi: z.string(),
  rationale_en: z.string().optional(),
  confidence: z.number(),
  requires_human_confirmation: z.boolean(),
});

export const RootCauseSecondOpinionSchema = z.object({
  opinion_status: z.string().optional(),
  agrees_with_python: z.boolean().nullable(),
  python_root_cause: z.string(),
  ai_proposed_root_cause: z.string().nullable().optional(),
  disagreement_reason_vi: z.string(),
  disagreement_reason_en: z.string().optional(),
  escalate_to_human: z.boolean(),
  confidence: z.number(),
});

export const InvestigationPayloadSchema = z.object({
  order_id: z.string(),
  merchant_id: z.string(),
  merchant_name: z.string(),
  actor: z.string(),
  question: z.string(),
  ai_mode: z.string(),
  prompt_version: z.string(),
  rule_version: z.string(),
  abstained: z.boolean(),
  pii_masked: z.boolean(),
  readonly_tools_used: z.number(),
  root_cause_code: z.string(),
  root_cause_name_vi: z.string(),
  root_cause_name_en: z.string().optional(),
  priority: z.string(),
  is_exception: z.boolean(),
  default_owner_vi: z.string(),
  default_owner_en: z.string().optional(),
  customer_payable_vnd: z.number(),
  contractual_net_vnd: z.number(),
  actual_received_vnd: z.number(),
  open_exposure_vnd: z.number(),
  expected_payout_date: z.string().nullable(),
  grace_limit_date: z.string().nullable(),
  cutoff_hour: z.number().nullable().optional(),
  double_charge_breakdown: DoubleChargeBreakdownSchema.nullable().optional(),
  requires_two_approvers: z.boolean(),
  chargeback_tracking: ChargebackTrackingSchema.nullable().optional(),
  confidence: z.number(),
  cited_evidence_ids: z.array(z.string()),
  summary_vi: z.string(),
  summary_en: z.string().optional(),
  explanation_vi: z.string(),
  explanation_en: z.string().optional(),
  recommended_action_vi: z.string(),
  recommended_action_en: z.string().optional(),
  approval_note_vi: z.string(),
  approval_note_en: z.string().optional(),
  claim_draft_vi: z.string(),
  claim_draft_en: z.string().optional(),
  second_opinion: RootCauseSecondOpinionSchema.nullable().optional(),
  unclear_match_decision: UnclearMatchDecisionSchema.nullable().optional(),
  decision_layer_schema: z.string().optional(),
  tool_trace: z.array(ToolCallStepSchema),
  guardrail_checks: z.array(GuardrailCheckSchema).optional(),
  guardrail_interventions_count: z.number().optional(),
  llm_metadata: z.object({
    provider_endpoint: z.string().nullable().optional(),
    model: z.string(),
    tool_rounds: z.number(),
    total_latency_ms: z.number(),
    fallback_reason: z.string().nullable().optional(),
  }),
});

export const InvestigateResponseSchema = z.object({
  investigation: InvestigationPayloadSchema,
  approval: z.record(z.unknown()).nullable().optional(),
});

export const OrderDetailSchema = z.object({
  summary: z.object({
    order_id: z.string(),
    merchant_id: z.string(),
    merchant_name: z.string(),
    channel_code: z.string(),
    channel_group: z.string(),
    channel_group_vi: z.string(),
    channel_group_en: z.string().optional(),
    method_code: z.string(),
    provider_code: z.string(),
    channel_order_ref: z.string(),
    order_time: z.string(),
    customer_payable_vnd: z.number(),
    contractual_net_vnd: z.number(),
    actual_received_vnd: z.number(),
    open_exposure_vnd: z.number(),
    expected_payout_date: z.string().nullable(),
    grace_limit_date: z.string().nullable(),
    overdue_days: z.number(),
    root_cause_code: z.string(),
    root_cause_name_vi: z.string(),
    root_cause_name_en: z.string().optional(),
    root_cause_definition_vi: z.string(),
    root_cause_definition_en: z.string().optional(),
    default_action_vi: z.string(),
    default_action_en: z.string().optional(),
    default_owner_vi: z.string(),
    default_owner_en: z.string().optional(),
    is_exception: z.boolean(),
    priority: z.string(),
    requires_two_approvers: z.boolean(),
    contract_id: z.string().nullable(),
    cutoff_hour: z.number().nullable().optional(),
    double_charge_breakdown: DoubleChargeBreakdownSchema.nullable().optional(),
    evidence_ids: z.array(z.string()),
    buyer_masked: z.object({
      name: z.string(),
      phone: z.string(),
      city: z.string(),
    }),
  }),
  money_timeline: z.array(
    z.object({
      step: z.number(),
      title: z.string(),
      title_en: z.string().optional(),
      status: z.string(),
      amount_vnd: z.number(),
      detail: z.string(),
      detail_en: z.string().optional(),
    }),
  ),
  existing_approvals: z.array(
    z.object({
      approval_id: z.string(),
      status: z.string(),
      required_approvers: z.number(),
    }),
  ),
});

export const EvidencePackSchema = z
  .object({
    pack_version: z.string(),
    merchant_id: z.string(),
    order_id: z.string(),
    integrity_sha256: z.string(),
  })
  .passthrough();

export type ToolCallStep = z.infer<typeof ToolCallStepSchema>;
export type InvestigationPayload = z.infer<typeof InvestigationPayloadSchema>;
export type OrderDetail = z.infer<typeof OrderDetailSchema>;

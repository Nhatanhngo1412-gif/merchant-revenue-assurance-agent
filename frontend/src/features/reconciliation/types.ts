import { z } from "zod";

export const MerchantDirectoryItemSchema = z.object({
  merchant_id: z.string(),
  merchant_name: z.string(),
  industry_name: z.string(),
  business_type_vi: z.string(),
  city: z.string(),
  account_masked: z.string(),
});

export const MerchantDirectoryResponseSchema = z.object({
  count: z.number(),
  merchants: z.array(MerchantDirectoryItemSchema),
});

export const LedgerOrderRowSchema = z.object({
  order_id: z.string(),
  merchant_id: z.string(),
  merchant_name: z.string(),
  channel_code: z.string(),
  channel_group: z.string(),
  channel_group_vi: z.string(),
  method_code: z.string(),
  provider_code: z.string(),
  channel_order_ref: z.string(),
  order_time: z.string(),
  customer_payable_vnd: z.number(),
  contractual_net_vnd: z.number(),
  actual_received_vnd: z.number(),
  open_exposure_vnd: z.number(),
  expected_payout_date: z.string().nullable(),
  overdue_days: z.number(),
  root_cause_code: z.string(),
  root_cause_name_vi: z.string(),
  is_exception: z.boolean(),
  priority: z.string(),
  requires_two_approvers: z.boolean(),
});

export const WorkspaceResponseSchema = z.object({
  as_of_date: z.string(),
  golden_orders: z.array(
    z.object({
      order_id: z.string(),
      merchant_id: z.string(),
      label_vi: z.string(),
      label_en: z.string(),
      scenario: z.string(),
    }),
  ),
  merchant: z.object({
    merchant_id: z.string(),
    merchant_name: z.string(),
    legal_name: z.string(),
    industry_name: z.string(),
    business_type_vi: z.string(),
    city: z.string(),
    district: z.string(),
    bank_name: z.string(),
    account_masked: z.string(),
    vat_registered: z.boolean(),
  }),
  kpis: z.object({
    total_orders: z.number(),
    matched_orders: z.number(),
    exception_orders: z.number(),
    match_rate_pct: z.string(),
    gmv_vnd: z.number(),
    expected_net_vnd: z.number(),
    actual_received_vnd: z.number(),
    open_exposure_abs_vnd: z.number(),
    total_deductions_vnd: z.number().optional(),
    effective_fee_pct: z.string().optional(),
    avg_settlement_days: z.number().nullable().optional(),
    chargeback_urgent_count: z.number().optional(),
    p0_count: z.number(),
    p1_count: z.number(),
    pending_approvals: z.number(),
    aml_alert_count: z.number(),
  }),
  aging: z
    .record(
      z.object({
        count: z.number(),
        exposure_vnd: z.number(),
      }),
    )
    .optional(),
  sme_lending: z.object({
    locked: z.boolean(),
    verified_revenue_vnd: z.number().nullable(),
  }),
  channels_6: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      orders: z.number(),
      gmv_vnd: z.number(),
      expected_vnd: z.number(),
      received_vnd: z.number().optional(),
      deductions_vnd: z.number().optional(),
      effective_fee_pct: z.string().optional(),
      match_rate_pct: z.string().optional(),
      avg_settlement_days: z.number().nullable().optional(),
      leakage_vnd: z.number(),
      exceptions: z.number(),
    }),
  ),
  vpbank_fit: z.array(
    z.object({
      product: z.string(),
      action_type: z.string().optional(),
      action_label_vi: z.string().optional(),
      is_market_first: z.boolean(),
      priority: z.string(),
      market_best_vi: z.string(),
      vpbank_closest_vi: z.string(),
      better_choice_condition_vi: z.string().optional(),
      fee_note: z.string(),
    }),
  ),
  non_sales_lines: z
    .array(
      z.object({
        statement_line_id: z.string(),
        booking_date: z.string(),
        amount_vnd: z.number(),
        category: z.string(),
        category_vi: z.string(),
        aml_risk: z.string(),
        description: z.string().optional(),
        advisory_vi: z.string().optional(),
      }),
    )
    .optional(),
  period_adjustments: z
    .array(
      z.object({
        line_id: z.string(),
        settlement_id: z.string(),
        provider_code: z.string(),
        amount_vnd: z.number(),
        description: z.string().optional(),
      }),
    )
    .optional(),
  orders: z.array(LedgerOrderRowSchema),
});

export const ChannelAdvisoryResponseSchema = z.object({
  merchant_id: z.string(),
  merchant_name: z.string(),
  ai_mode: z.string(),
  prompt_version: z.string(),
  prompt_used: z.string(),
  focus_question: z.string().optional(),
  headline_vi: z.string(),
  channel_diagnosis_vi: z.string(),
  vpbank_recommendation_vi: z.string(),
  vpbank_better_condition_vi: z.string(),
  disclaimer_vi: z.string(),
  guardrail_checks: z
    .array(
      z.object({
        id: z.string(),
        name_vi: z.string(),
        status: z.string(),
        detail_vi: z.string(),
      }),
    )
    .optional(),
  guardrail_interventions_count: z.number().optional(),
  llm_metadata: z.object({
    provider_endpoint: z.string().nullable().optional(),
    model: z.string(),
    total_latency_ms: z.number(),
    fallback_reason: z.string().nullable().optional(),
  }),
});

export type MerchantDirectoryItem = z.infer<typeof MerchantDirectoryItemSchema>;
export type LedgerOrderRow = z.infer<typeof LedgerOrderRowSchema>;
export type WorkspaceResponse = z.infer<typeof WorkspaceResponseSchema>;
export type ChannelAdvisoryResponse = z.infer<typeof ChannelAdvisoryResponseSchema>;

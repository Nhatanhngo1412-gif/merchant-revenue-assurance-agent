import { z } from "zod";

export const MerchantDirectoryItemSchema = z.object({
  merchant_id: z.string(),
  merchant_name: z.string(),
  industry_name: z.string(),
  business_type_vi: z.string(),
  business_type_en: z.string().optional(),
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
  overdue_days: z.number(),
  root_cause_code: z.string(),
  root_cause_name_vi: z.string(),
  root_cause_name_en: z.string().optional(),
  is_exception: z.boolean(),
  priority: z.string(),
  requires_two_approvers: z.boolean(),
});

export const ProviderMetricsSchema = z.object({
  provider_code: z.string(),
  orders: z.number().int().positive(),
  effective_fee_pct: z.string(),
  match_rate_pct: z.string(),
  avg_settlement_days: z.number().nullable(),
  leakage_vnd: z.number().int().nonnegative(),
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
    business_type_en: z.string().optional(),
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
  vpbank_fit_consented: z.boolean().optional(),
  channels_6: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      providers: z.array(z.string()).optional(),
      provider_metrics: z.array(ProviderMetricsSchema).optional(),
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
      channel_key: z.string().optional(),
      providers: z.array(z.string()).optional(),
      product: z.string(),
      product_en: z.string().optional(),
      action_type: z.string().optional(),
      action_label_vi: z.string().optional(),
      action_label_en: z.string().optional(),
      is_market_first: z.boolean(),
      priority: z.string(),
      market_best_vi: z.string(),
      market_best_en: z.string().optional(),
      vpbank_closest_vi: z.string(),
      vpbank_closest_en: z.string().optional(),
      better_choice_condition_vi: z.string().optional(),
      better_choice_condition_en: z.string().optional(),
      fee_note: z.string(),
      fee_note_en: z.string().optional(),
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
        category_en: z.string().optional(),
        aml_risk: z.string(),
        description: z.string().optional(),
        advisory_vi: z.string().optional(),
        advisory_en: z.string().optional(),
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
        description_en: z.string().optional(),
      }),
    )
    .optional(),
  orders: z.array(LedgerOrderRowSchema),
});

export const ChannelRankedOptionSchema = z.object({
  rank: z.number(),
  channel_key: z.string(),
  channel_label: z.string(),
  current_providers: z.array(z.string()).optional(),
  provider_metrics: z.array(ProviderMetricsSchema).optional(),
  decision: z.string(),
  decision_label_vi: z.string(),
  decision_label_en: z.string().optional(),
  is_keep_current: z.boolean().optional(),
  market_number_one_vi: z.string(),
  market_number_one_en: z.string().optional(),
  vpbank_comparison_vi: z.string(),
  vpbank_comparison_en: z.string().optional(),
  vpbank_better_when_vi: z.string(),
  vpbank_better_when_en: z.string().optional(),
  reason_vi: z.string(),
  reason_en: z.string().optional(),
  metrics: z
    .object({
      orders: z.number(),
      gmv_vnd: z.number(),
      effective_fee_pct: z.string(),
      avg_settlement_days: z.number().nullable().optional(),
      match_rate_pct: z.string(),
      leakage_vnd: z.number(),
      exceptions: z.number(),
    })
    .optional(),
});

export const ChannelAdvisoryResponseSchema = z.object({
  provider_metrics: z.record(z.array(ProviderMetricsSchema)).optional(),
  merchant_id: z.string(),
  merchant_name: z.string(),
  ai_mode: z.string(),
  prompt_version: z.string(),
  prompt_used: z.string(),
  decision_layer_schema: z.string().optional(),
  vpbank_fit_consented: z.boolean().optional(),
  focus_question: z.string().optional(),
  headline_vi: z.string(),
  headline_en: z.string().optional(),
  channel_diagnosis_vi: z.string(),
  channel_diagnosis_en: z.string().optional(),
  vpbank_recommendation_vi: z.string(),
  vpbank_recommendation_en: z.string().optional(),
  vpbank_better_condition_vi: z.string(),
  vpbank_better_condition_en: z.string().optional(),
  disclaimer_vi: z.string(),
  disclaimer_en: z.string().optional(),
  channel_rankings: z.array(ChannelRankedOptionSchema).optional(),
  guardrail_checks: z
    .array(
      z.object({
        id: z.string(),
        name_vi: z.string(),
        name_en: z.string().optional(),
        status: z.string(),
        detail_vi: z.string(),
        detail_en: z.string().optional(),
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

export const OwnerQaResponseSchema = z.object({
  merchant_id: z.string(),
  merchant_name: z.string(),
  question: z.string(),
  ai_mode: z.string(),
  prompt_version: z.string(),
  prompt_used: z.string(),
  decision_layer_schema: z.string().optional(),
  plain_answer_vi: z.string(),
  plain_answer_en: z.string().optional(),
  period_comparison_vi: z.string().optional(),
  period_comparison_en: z.string().optional(),
  action_tip_vi: z.string().optional(),
  action_tip_en: z.string().optional(),
  key_drivers: z
    .array(
      z.object({
        label_vi: z.string(),
        label_en: z.string().optional(),
        amount_vnd: z.number(),
        record_ids: z.array(z.string()),
      }),
    )
    .optional(),
  cited_record_ids: z.array(z.string()),
  confidence: z.number().optional(),
  guardrail_checks: z
    .array(
      z.object({
        id: z.string(),
        name_vi: z.string(),
        name_en: z.string().optional(),
        status: z.string(),
        detail_vi: z.string(),
        detail_en: z.string().optional(),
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
export type ChannelRankedOption = z.infer<typeof ChannelRankedOptionSchema>;
export type ChannelAdvisoryResponse = z.infer<typeof ChannelAdvisoryResponseSchema>;
export type OwnerQaResponse = z.infer<typeof OwnerQaResponseSchema>;

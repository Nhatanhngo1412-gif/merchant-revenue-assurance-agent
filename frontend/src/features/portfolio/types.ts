import { z } from "zod";

export const PortfolioMerchantSchema = z.object({
  merchant_id: z.string(),
  merchant_name: z.string(),
  industry_name: z.string(),
  business_type_vi: z.string(),
  city: z.string(),
  bank_name: z.string(),
  account_masked: z.string(),
  total_orders: z.number(),
  exception_orders: z.number(),
  match_rate_pct: z.string(),
  gmv_vnd: z.number(),
  open_exposure_abs_vnd: z.number(),
  p0_count: z.number(),
  p1_count: z.number(),
  aml_alert_count: z.number(),
  sme_lending_locked: z.boolean(),
  verified_revenue_vnd: z.number().nullable(),
  top_vpbank_product: z.string(),
});

export const AmlAlertSchema = z.object({
  statement_line_id: z.string(),
  merchant_id: z.string(),
  merchant_name: z.string(),
  bank_name: z.string(),
  booking_date: z.string(),
  amount_vnd: z.number(),
  counterparty: z.string(),
  description: z.string(),
  category: z.string(),
  category_vi: z.string(),
  aml_risk: z.string(),
  advisory_vi: z.string(),
});

export const PortfolioOverviewSchema = z.object({
  as_of_date: z.string(),
  totals: z.object({
    merchant_count: z.number(),
    total_orders: z.number(),
    total_exceptions: z.number(),
    total_gmv_vnd: z.number(),
    total_leakage_vnd: z.number(),
    consented_lending_count: z.number(),
    aml_alert_count: z.number(),
  }),
  merchants: z.array(PortfolioMerchantSchema),
  aml_alerts: z.array(AmlAlertSchema),
});

export type PortfolioOverview = z.infer<typeof PortfolioOverviewSchema>;

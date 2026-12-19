import { apiRequest } from "../../shared/http/apiClient";
import {
  EvidencePackSchema,
  InvestigateResponseSchema,
  OrderDetail,
  OrderDetailSchema,
} from "./types";

export function fetchOrderDetail(merchantId: string, orderId: string): Promise<OrderDetail> {
  return apiRequest(`/api/v1/merchants/${merchantId}/orders/${orderId}`, OrderDetailSchema, {
    overrideMerchantContext: merchantId,
  });
}

export function runOrderInvestigation(params: {
  merchantId: string;
  orderId: string;
  question?: string;
  createProposal?: boolean;
}) {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/orders/${params.orderId}/investigate`,
    InvestigateResponseSchema,
    {
      method: "POST",
      includeLLMHeaders: true,
      overrideMerchantContext: params.merchantId,
      body: {
        question: params.question ?? "",
        create_proposal: Boolean(params.createProposal),
      },
    },
  );
}

export function fetchEvidencePack(merchantId: string, orderId: string) {
  return apiRequest(
    `/api/v1/merchants/${merchantId}/orders/${orderId}/evidence-pack`,
    EvidencePackSchema,
    { overrideMerchantContext: merchantId },
  );
}

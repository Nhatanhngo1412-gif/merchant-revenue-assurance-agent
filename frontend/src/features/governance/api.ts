import { z } from "zod";
import { apiRequest } from "../../shared/http/apiClient";
import {
  AuditEventsResponseSchema,
  ConsentListResponseSchema,
  ConsentUpdateResponseSchema,
} from "./types";

export function fetchConsents(merchantId: string) {
  return apiRequest(`/api/v1/merchants/${merchantId}/consents`, ConsentListResponseSchema);
}

export function updateConsentScope(params: {
  merchantId: string;
  scope: string;
  granted: boolean;
}) {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/consents`,
    ConsentUpdateResponseSchema,
    {
      method: "PUT",
      body: {
        scope: params.scope,
        granted: params.granted,
      },
    },
  );
}

export function fetchAuditEvents(merchantId: string) {
  return apiRequest(`/api/v1/merchants/${merchantId}/audit-events`, AuditEventsResponseSchema);
}

export function probeCrossTenantRead(currentMerchantId: string, targetMerchantId: string) {
  return apiRequest(
    `/api/v1/merchants/${targetMerchantId}/workspace`,
    z.record(z.unknown()),
    {
      overrideMerchantContext: currentMerchantId,
    },
  );
}

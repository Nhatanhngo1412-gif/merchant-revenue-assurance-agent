import { z } from "zod";
import { apiRequest } from "../../shared/http/apiClient";
import { PortfolioOverviewSchema } from "./types";

export function fetchPortfolioOverview() {
  return apiRequest("/api/v1/portfolio/overview", PortfolioOverviewSchema);
}

export function attemptUnauthorizedRmConsentToggle(merchantId: string) {
  return apiRequest(
    `/api/v1/merchants/${merchantId}/consents`,
    z.record(z.unknown()),
    {
      method: "PUT",
      body: {
        scope: "SME_LENDING_VERIFIED_REVENUE",
        granted: true,
      },
    },
  );
}

import { apiRequest } from "../../shared/http/apiClient";
import { ApprovalSingleResponseSchema, ApprovalsListResponseSchema } from "./types";

export function fetchApprovals(merchantId: string) {
  return apiRequest(`/api/v1/merchants/${merchantId}/approvals`, ApprovalsListResponseSchema);
}

export function decideApproval(params: {
  merchantId: string;
  approvalId: string;
  decision: "approve" | "reject";
  note?: string;
}) {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/approvals/${params.approvalId}/decide`,
    ApprovalSingleResponseSchema,
    {
      method: "POST",
      body: {
        decision: params.decision,
        note: params.note ?? "",
      },
    },
  );
}

export function closeApprovalCase(params: {
  merchantId: string;
  approvalId: string;
  proofRef: string;
}) {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/approvals/${params.approvalId}/close`,
    ApprovalSingleResponseSchema,
    {
      method: "POST",
      body: {
        proof_ref: params.proofRef,
      },
    },
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  closeApprovalCase,
  createApprovalProposal,
  decideApproval,
  fetchApprovals,
} from "./api";

export function useApprovals(merchantId: string) {
  return useQuery({
    queryKey: ["approvals", merchantId],
    queryFn: () => fetchApprovals(merchantId),
    enabled: Boolean(merchantId),
  });
}

export function useCreateApprovalMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createApprovalProposal,
    onSuccess: (_data, variables) => {
      const targetMerchantId = variables.merchantId || merchantId;
      for (const mid of new Set([merchantId, targetMerchantId])) {
        void queryClient.invalidateQueries({ queryKey: ["approvals", mid] });
        void queryClient.invalidateQueries({ queryKey: ["workspace", mid] });
        void queryClient.invalidateQueries({ queryKey: ["audit-events", mid] });
      }
    },
  });
}

export function useDecideApprovalMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: decideApproval,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["approvals", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

export function useCloseApprovalMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: closeApprovalCase,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["approvals", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

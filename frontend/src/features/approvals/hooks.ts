import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { closeApprovalCase, decideApproval, fetchApprovals } from "./api";

export function useApprovals(merchantId: string) {
  return useQuery({
    queryKey: ["approvals", merchantId],
    queryFn: () => fetchApprovals(merchantId),
    enabled: Boolean(merchantId),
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

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchEvidencePack, fetchOrderDetail, runOrderInvestigation } from "./api";

export function useOrderDetail(merchantId: string, orderId: string | null) {
  return useQuery({
    queryKey: ["order-detail", merchantId, orderId],
    queryFn: () => fetchOrderDetail(merchantId, orderId!),
    enabled: Boolean(merchantId && orderId),
  });
}

export function useInvestigateOrderMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runOrderInvestigation,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["approvals", merchantId] });
      void queryClient.invalidateQueries({
        queryKey: ["order-detail", merchantId, variables.orderId],
      });
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

export function useExportEvidencePackMutation() {
  return useMutation({
    mutationFn: ({ merchantId, orderId }: { merchantId: string; orderId: string }) =>
      fetchEvidencePack(merchantId, orderId),
  });
}

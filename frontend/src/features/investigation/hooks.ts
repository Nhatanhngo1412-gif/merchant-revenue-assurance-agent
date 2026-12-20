import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchEvidencePack,
  fetchOrderDetail,
  runOrderInvestigation,
  runOrderInvestigationStream,
} from "./api";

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
      const targetMerchantId = variables.merchantId || merchantId;
      for (const mid of new Set([merchantId, targetMerchantId])) {
        void queryClient.invalidateQueries({ queryKey: ["approvals", mid] });
        void queryClient.invalidateQueries({
          queryKey: ["order-detail", mid, variables.orderId],
        });
        void queryClient.invalidateQueries({ queryKey: ["workspace", mid] });
        void queryClient.invalidateQueries({ queryKey: ["audit-events", mid] });
      }
    },
  });
}

export function useInvestigateOrderStreamMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runOrderInvestigationStream,
    onSuccess: (_data, variables) => {
      const targetMerchantId = variables.merchantId || merchantId;
      for (const mid of new Set([merchantId, targetMerchantId])) {
        void queryClient.invalidateQueries({ queryKey: ["approvals", mid] });
        void queryClient.invalidateQueries({
          queryKey: ["order-detail", mid, variables.orderId],
        });
        void queryClient.invalidateQueries({ queryKey: ["workspace", mid] });
        void queryClient.invalidateQueries({ queryKey: ["audit-events", mid] });
      }
    },
  });
}

export function useExportEvidencePackMutation() {
  return useMutation({
    mutationFn: ({ merchantId, orderId }: { merchantId: string; orderId: string }) =>
      fetchEvidencePack(merchantId, orderId),
  });
}

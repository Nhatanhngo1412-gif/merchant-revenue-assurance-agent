import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearUploadedTrialOrders, uploadBtcDatasetBundle, uploadOrdersBatch } from "./api";

export function useUploadBatchMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadOrdersBatch(merchantId, file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

export function useUploadBtcBundleMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (files: File[]) => uploadBtcDatasetBundle(merchantId, files),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["merchants"] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

export function useClearUploadedOrdersMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => clearUploadedTrialOrders(merchantId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

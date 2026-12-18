import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadOrdersBatch } from "./api";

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

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAuditEvents, fetchConsents, updateConsentScope } from "./api";

export function useConsents(merchantId: string) {
  return useQuery({
    queryKey: ["consents", merchantId],
    queryFn: () => fetchConsents(merchantId),
    enabled: Boolean(merchantId),
  });
}

export function useAuditEvents(merchantId: string) {
  return useQuery({
    queryKey: ["audit-events", merchantId],
    queryFn: () => fetchAuditEvents(merchantId),
    enabled: Boolean(merchantId),
  });
}

export function useUpdateConsentMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateConsentScope,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["consents", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["workspace", merchantId] });
      void queryClient.invalidateQueries({ queryKey: ["portfolio-overview"] });
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

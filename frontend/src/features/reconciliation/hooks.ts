import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  askOwnerQuestion,
  fetchMerchantDirectory,
  fetchMerchantWorkspace,
  runChannelAdvisory,
  WorkspaceFilters,
} from "./api";

export function useMerchantDirectory() {
  return useQuery({
    queryKey: ["merchants-directory"],
    queryFn: fetchMerchantDirectory,
    staleTime: 60_000,
  });
}

export function useMerchantWorkspace(merchantId: string, filters: WorkspaceFilters) {
  return useQuery({
    queryKey: ["workspace", merchantId, filters],
    queryFn: () => fetchMerchantWorkspace(merchantId, filters),
    enabled: Boolean(merchantId),
  });
}

export function useChannelAdvisoryMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runChannelAdvisory,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

export function useOwnerQuestionMutation(merchantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: askOwnerQuestion,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["audit-events", merchantId] });
    },
  });
}

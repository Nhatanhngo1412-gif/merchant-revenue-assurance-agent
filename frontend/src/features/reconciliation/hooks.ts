import { useQuery } from "@tanstack/react-query";
import { fetchMerchantDirectory, fetchMerchantWorkspace, WorkspaceFilters } from "./api";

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

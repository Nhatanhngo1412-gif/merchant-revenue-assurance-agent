import { useQuery } from "@tanstack/react-query";
import { fetchPortfolioOverview } from "./api";

export function usePortfolioOverview(enabled: boolean) {
  return useQuery({
    queryKey: ["portfolio-overview"],
    queryFn: fetchPortfolioOverview,
    enabled,
  });
}

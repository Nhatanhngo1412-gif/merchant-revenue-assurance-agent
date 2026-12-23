import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchAgentSpec, probeCustomLLMConnection } from "./api";

export function useAgentSpec() {
  return useQuery({
    queryKey: ["agent-spec"],
    queryFn: fetchAgentSpec,
  });
}

export function useProbeLLMConnectionMutation() {
  return useMutation({
    mutationFn: probeCustomLLMConnection,
  });
}

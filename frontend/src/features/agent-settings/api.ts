import { apiRequest } from "../../shared/http/apiClient";
import { AgentSpecResponseSchema, TestConnectionResponseSchema } from "./types";

export function fetchAgentSpec() {
  return apiRequest("/api/v1/agent/spec", AgentSpecResponseSchema, {
    includeLLMHeaders: true,
  });
}

export function probeCustomLLMConnection(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxToolRounds: number;
}) {
  return apiRequest("/api/v1/agent/test-connection", TestConnectionResponseSchema, {
    method: "POST",
    includeLLMHeaders: true,
    body: {
      base_url: params.baseUrl,
      api_key: params.apiKey,
      model: params.model,
      temperature: params.temperature,
      max_tool_rounds: params.maxToolRounds,
    },
  });
}

import { apiRequest } from "../../shared/http/apiClient";
import {
  ChannelAdvisoryResponse,
  ChannelAdvisoryResponseSchema,
  MerchantDirectoryResponseSchema,
  OwnerQaResponse,
  OwnerQaResponseSchema,
  WorkspaceResponse,
  WorkspaceResponseSchema,
} from "./types";

export function fetchMerchantDirectory() {
  return apiRequest("/api/v1/merchants", MerchantDirectoryResponseSchema);
}

export interface WorkspaceFilters {
  onlyExceptions?: boolean;
  priority?: string;
  channelGroup?: string;
  query?: string;
}

export function fetchMerchantWorkspace(
  merchantId: string,
  filters: WorkspaceFilters = {},
): Promise<WorkspaceResponse> {
  const params = new URLSearchParams();
  if (filters.onlyExceptions) params.set("only_exceptions", "true");
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.channelGroup) params.set("channel_group", filters.channelGroup);
  if (filters.query && filters.query.trim()) params.set("q", filters.query.trim());
  const qs = params.toString();
  return apiRequest(
    `/api/v1/merchants/${merchantId}/workspace${qs ? `?${qs}` : ""}`,
    WorkspaceResponseSchema,
  );
}

export function runChannelAdvisory(params: {
  merchantId: string;
  focusQuestion?: string;
}): Promise<ChannelAdvisoryResponse> {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/advisory`,
    ChannelAdvisoryResponseSchema,
    {
      method: "POST",
      includeLLMHeaders: true,
      overrideMerchantContext: params.merchantId,
      body: {
        focus_question: params.focusQuestion ?? "",
      },
    },
  );
}

export function askOwnerQuestion(params: {
  merchantId: string;
  question: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
}): Promise<OwnerQaResponse> {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/ask-owner`,
    OwnerQaResponseSchema,
    {
      method: "POST",
      includeLLMHeaders: true,
      overrideMerchantContext: params.merchantId,
      body: {
        question: params.question,
        history: (params.history ?? []).slice(-6),
      },
    },
  );
}

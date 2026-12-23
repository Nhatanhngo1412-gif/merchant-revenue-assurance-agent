import {
  ApiClientError,
  apiRequest,
  buildRequestHeaders,
  localizeApiErrorMessage,
  resolveApiUrl,
} from "../../shared/http/apiClient";
import { readActiveLocale, trText } from "../../shared/i18n/activeLocale";
import {
  EvidencePackSchema,
  InvestigateResponseSchema,
  OrderDetail,
  OrderDetailSchema,
  ToolCallStep,
  ToolCallStepSchema,
} from "./types";

export function fetchOrderDetail(merchantId: string, orderId: string): Promise<OrderDetail> {
  return apiRequest(`/api/v1/merchants/${merchantId}/orders/${orderId}`, OrderDetailSchema, {
    overrideMerchantContext: merchantId,
  });
}

export function runOrderInvestigation(params: {
  merchantId: string;
  orderId: string;
  question?: string;
  createProposal?: boolean;
}) {
  return apiRequest(
    `/api/v1/merchants/${params.merchantId}/orders/${params.orderId}/investigate`,
    InvestigateResponseSchema,
    {
      method: "POST",
      includeLLMHeaders: true,
      overrideMerchantContext: params.merchantId,
      body: {
        question: params.question ?? "",
        create_proposal: Boolean(params.createProposal),
      },
    },
  );
}

const STAGE_EN: Record<string, (payload: Record<string, unknown>) => string> = {
  init: () => "Locking single-merchant scope & masking customer PII (GR-01 / GR-02)…",
  guardrails: () => "Running 6 post-checks (VND grounding, record citations & false-alarm guard)…",
  tools: (payload) => {
    const orderId = String(payload.order_id ?? "").trim();
    return orderId
      ? `Opening evidence records for order ${orderId}…`
      : "Opening evidence records (8 read-only tools)…";
  },
  synthesizing: (payload) => {
    const count = String(payload.message_vi ?? "").match(/\d+/)?.[0];
    return count
      ? `Finished reading ${count} evidence sources — AI assistant is synthesizing the conclusion…`
      : "Finished reading evidence sources — AI assistant is synthesizing the conclusion…";
  },
};

export async function runOrderInvestigationStream(params: {
  merchantId: string;
  orderId: string;
  question?: string;
  createProposal?: boolean;
  onStage?: (messageVi: string) => void;
  onToolStep?: (step: ToolCallStep) => void;
}) {
  const locale = readActiveLocale();
  const headers = {
    ...buildRequestHeaders({
      includeLLMHeaders: true,
      overrideMerchantContext: params.merchantId,
    }),
    "Content-Type": "application/json",
    Accept: "text/event-stream, application/json",
  };

  const response = await fetch(
    resolveApiUrl(`/api/v1/merchants/${params.merchantId}/orders/${params.orderId}/investigate-stream`),
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        question: params.question ?? "",
        create_proposal: Boolean(params.createProposal),
      }),
    },
  );

  if (!response.ok) {
    let errCode = `HTTP_${response.status}`;
    let errMsg = trText(
      `Yêu cầu thất bại với mã HTTP ${response.status}`,
      `Request failed with HTTP ${response.status}`,
      locale,
    );
    try {
      const payload = (await response.json()) as {
        detail?: string;
        error?: { code?: string; message?: string };
      };
      errCode = payload.error?.code ?? errCode;
      errMsg = payload.error?.message ?? payload.detail ?? errMsg;
    } catch {
      // Non-JSON error
    }
    throw new ApiClientError(
      response.status,
      errCode,
      localizeApiErrorMessage(errCode, errMsg, locale),
    );
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("text/event-stream") || !response.body) {
    const json: unknown = await response.json();
    const parsed = InvestigateResponseSchema.parse(json);
    for (const st of parsed.investigation.tool_trace) {
      params.onToolStep?.(st);
    }
    return parsed;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalPayload: unknown = null;

  const processFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsedData: Record<string, unknown>;
    try {
      parsedData = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === "stage") {
      const msgVi = parsedData.message_vi;
      if (locale === "vi") {
        if (typeof msgVi === "string" && msgVi) params.onStage?.(msgVi);
      } else {
        const stageKey = typeof parsedData.stage === "string" ? parsedData.stage : "";
        const localized = STAGE_EN[stageKey]?.(parsedData) ?? "";
        if (localized) params.onStage?.(localized);
      }
    } else if (eventName === "tool_step") {
      const stepRes = ToolCallStepSchema.safeParse(parsedData);
      if (stepRes.success) params.onToolStep?.(stepRes.data);
    } else if (eventName === "complete") {
      finalPayload = parsedData;
    } else if (eventName === "error") {
      const streamCode = typeof parsedData.code === "string" ? parsedData.code : "STREAM_ERROR";
      const msg = localizeApiErrorMessage(
        streamCode,
        typeof parsedData.message === "string"
          ? parsedData.message
          : trText("Lỗi luồng AI.", "AI stream error.", locale),
        locale,
      );
      throw new ApiClientError(500, streamCode, msg);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        if (frame.trim()) processFrame(frame);
      }
    }
    if (done) {
      if (buffer.trim()) processFrame(buffer);
      break;
    }
  }

  if (!finalPayload) {
    throw new ApiClientError(
      502,
      "INCOMPLETE_STREAM",
      trText(
        "Luồng phản hồi AI kết thúc trước khi có kết luận.",
        "AI response stream ended before a conclusion was produced.",
        locale,
      ),
    );
  }
  return InvestigateResponseSchema.parse(finalPayload);
}

export function fetchEvidencePack(merchantId: string, orderId: string) {
  return apiRequest(
    `/api/v1/merchants/${merchantId}/orders/${orderId}/evidence-pack`,
    EvidencePackSchema,
    { overrideMerchantContext: merchantId },
  );
}

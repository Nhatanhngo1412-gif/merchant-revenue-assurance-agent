import { ZodType } from "zod";
import { appEnv } from "../../config/env";
import { tokenStore } from "../storage/tokenStore";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  formData?: FormData;
  includeLLMHeaders?: boolean;
  overrideMerchantContext?: string;
}

export function resolveApiUrl(path: string): string {
  const base = appEnv.VITE_API_BASE_URL.trim().replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function buildRequestHeaders(
  options: Pick<RequestOptions, "includeLLMHeaders" | "overrideMerchantContext"> = {},
): Record<string, string> {
  const session = tokenStore.getSession();
  const headers: Record<string, string> = {
    "X-RevGuard-Role": session.role,
    "X-RevGuard-Merchant": options.overrideMerchantContext ?? session.merchantId,
    "X-RevGuard-Actor": encodeURIComponent(session.actorName),
  };

  if (options.includeLLMHeaders) {
    const llm = tokenStore.getLLMConfig();
    if (llm.preset === "offline") {
      headers["X-RevGuard-LLM-Mode"] = "offline";
    } else if (llm.preset === "local_onprem") {
      headers["X-RevGuard-LLM-Base-Url"] = llm.baseUrl;
      headers["X-RevGuard-LLM-Model"] = llm.model;
      headers["X-RevGuard-LLM-Temperature"] = String(llm.temperature);
      headers["X-RevGuard-LLM-Max-Rounds"] = String(llm.maxToolRounds);
      headers["X-RevGuard-LLM-Key"] = llm.apiKey.trim() || "ollama-local";
    } else if (llm.apiKey.trim()) {
      headers["X-RevGuard-LLM-Base-Url"] = llm.baseUrl;
      headers["X-RevGuard-LLM-Model"] = llm.model;
      headers["X-RevGuard-LLM-Temperature"] = String(llm.temperature);
      headers["X-RevGuard-LLM-Max-Rounds"] = String(llm.maxToolRounds);
      headers["X-RevGuard-LLM-Key"] = llm.apiKey.trim();
    }
  }
  return headers;
}

function formatApiErrorDetail(detail: unknown): string | null {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length > 0) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const rec = item as { loc?: unknown[]; msg?: string };
          const field = Array.isArray(rec.loc) ? String(rec.loc[rec.loc.length - 1] ?? "") : "";
          if (field === "proof_ref") {
            return "Vui lòng nhập mã chứng từ (ví dụ: BNK-REF-001) trước khi đóng hồ sơ.";
          }
          if (field === "question") {
            return "Câu hỏi cần tối thiểu 2 ký tự.";
          }
          if (typeof rec.msg === "string" && rec.msg.trim()) {
            return field ? `${field}: ${rec.msg}` : rec.msg;
          }
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join(" · ");
  }
  if (detail && typeof detail === "object") {
    const rec = detail as { message?: string };
    if (typeof rec.message === "string" && rec.message.trim()) return rec.message.trim();
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  schema: ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const headers = buildRequestHeaders(options);

  let fetchBody: BodyInit | undefined;
  if (options.formData) {
    fetchBody = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(options.body);
  }

  const response = await fetch(resolveApiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: fetchBody,
  });

  if (!response.ok) {
    let errCode = `HTTP_${response.status}`;
    let errMsg = `Yêu cầu thất bại với mã HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as {
        detail?: unknown;
        error?: { code?: string; message?: string };
      };
      errCode = payload.error?.code ?? errCode;
      errMsg =
        (typeof payload.error?.message === "string" && payload.error.message.trim()
          ? payload.error.message.trim()
          : null) ??
        formatApiErrorDetail(payload.detail) ??
        errMsg;
    } catch {
      // Non-JSON error body
    }
    throw new ApiClientError(response.status, errCode, errMsg);
  }

  const json: unknown = await response.json();
  return schema.parse(json);
}

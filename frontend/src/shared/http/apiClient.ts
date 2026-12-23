import { ZodType } from "zod";
import { appEnv } from "../../config/env";
import { hasVietnameseText, readActiveLocale, trText } from "../i18n/activeLocale";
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

const ERROR_CODE_EN: Record<string, string> = {
  TENANT_ISOLATION_VIOLATION: "Cross-store data access is blocked for this session.",
  RBAC_PERMISSION_DENIED: "Your current role is not allowed to perform this action.",
  RESOURCE_NOT_FOUND: "The requested record could not be found.",
  MAKER_CHECKER_CONFLICT:
    "Maker-Checker policy blocked this action. Step 1 (Maker) must be signed by the Store Accountant and Step 2 (Checker) by the Store Owner.",
  DOMAIN_VALIDATION_ERROR: "The request failed validation. Check the required fields and try again.",
  TOOL_NOT_ALLOWED: "The AI assistant attempted a tool that is not on the read-only allow-list.",
  UPSTREAM_LLM_ERROR: "The configured LLM endpoint could not be reached. Check the connection settings and try again.",
  STREAM_ERROR: "The AI stream reported an error.",
  INCOMPLETE_STREAM: "The AI response stream ended before a conclusion was produced.",
  MAKER_CHECKER_SELF_APPROVAL:
    "The same signer cannot approve both Step 1 and Step 2. Switch to the Store Accountant for Step 1, then the Store Owner for Step 2.",
};

/**
 * Ensures English UI never surfaces an untranslated Vietnamese server error
 * verbatim; falls back to a clear English message keyed by the error code.
 */
export function localizeApiErrorMessage(
  code: string,
  message: string,
  locale: "vi" | "en" = readActiveLocale(),
): string {
  if (locale === "vi") return message;
  if (!hasVietnameseText(message)) return message;
  return ERROR_CODE_EN[code] ?? "The request could not be completed. Please check the inputs and try again.";
}

function formatApiErrorDetail(detail: unknown, locale = readActiveLocale()): string | null {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length > 0) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const rec = item as { loc?: unknown[]; msg?: string };
          const field = Array.isArray(rec.loc) ? String(rec.loc[rec.loc.length - 1] ?? "") : "";
          if (field === "proof_ref") {
            return trText(
              "Vui lòng nhập mã chứng từ (ví dụ: BNK-REF-001) trước khi đóng hồ sơ.",
              "Please enter a proof reference (e.g. BNK-REF-001) before closing the case.",
              locale,
            );
          }
          if (field === "question") {
            return trText(
              "Câu hỏi cần tối thiểu 2 ký tự.",
              "Question must be at least 2 characters.",
              locale,
            );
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

  const locale = readActiveLocale();
  if (!response.ok) {
    let errCode = `HTTP_${response.status}`;
    let errMsg = trText(
      `Yêu cầu thất bại với mã HTTP ${response.status}`,
      `Request failed with HTTP ${response.status}`,
      locale,
    );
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
    throw new ApiClientError(
      response.status,
      errCode,
      localizeApiErrorMessage(errCode, errMsg, locale),
    );
  }

  const json: unknown = await response.json();
  return schema.parse(json);
}

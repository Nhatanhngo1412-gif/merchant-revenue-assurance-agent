export type UserRoleKey =
  | "merchant_accountant"
  | "merchant_owner"
  | "bank_rm"
  | "ops_auditor";

export interface SessionState {
  role: UserRoleKey;
  merchantId: string;
  actorName: string;
}

export type LLMProviderPreset =
  | "local_onprem"
  | "openai"
  | "gemini"
  | "deepseek"
  | "custom"
  | "offline";

export interface CustomLLMConfig {
  preset: LLMProviderPreset;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxToolRounds: number;
}

export const LLM_PRESET_DEFAULTS: Record<
  Exclude<LLMProviderPreset, "offline">,
  { label: string; baseUrl: string; defaultModel: string }
> = {
  local_onprem: {
    label: "100% Local On-Premise (Ollama / vLLM · Nội bộ Ngân hàng)",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5:3b",
  },
  openai: {
    label: "OpenAI Official",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
  },
  gemini: {
    label: "Google Gemini Official (OpenAI-Compatible)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-3.1-flash-lite",
  },
  deepseek: {
    label: "DeepSeek Official",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
  },
  custom: {
    label: "Custom OpenAI-Compatible Endpoint (VPC / Private)",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
  },
};

const SESSION_KEY = "revguard.session.v2";
const LLM_META_KEY = "revguard.llm_meta.v2";
const LLM_SECRET_KEY = "revguard.llm_key.session.v2";

const DEFAULT_SESSION: SessionState = {
  role: "merchant_accountant",
  merchantId: "MCH-018",
  actorName: "Nguyễn Lan Anh (Kế toán)",
};

const DEFAULT_LLM_CONFIG: CustomLLMConfig = {
  preset: "openai",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  temperature: 0,
  maxToolRounds: 5,
};

let memorySession: SessionState = { ...DEFAULT_SESSION };
let memoryLlmConfig: CustomLLMConfig = { ...DEFAULT_LLM_CONFIG };

export const tokenStore = {
  getSession(): SessionState {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return memorySession;
      const parsed = JSON.parse(raw) as Partial<SessionState>;
      memorySession = {
        role: parsed.role ?? DEFAULT_SESSION.role,
        merchantId: parsed.merchantId ?? DEFAULT_SESSION.merchantId,
        actorName: parsed.actorName ?? DEFAULT_SESSION.actorName,
      };
      return memorySession;
    } catch {
      return memorySession;
    }
  },

  setSession(next: SessionState): void {
    memorySession = next;
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  },

  getLLMConfig(): CustomLLMConfig {
    try {
      const rawMeta = window.localStorage.getItem(LLM_META_KEY);
      const sessionKey = window.sessionStorage.getItem(LLM_SECRET_KEY) ?? "";
      if (!rawMeta) {
        memoryLlmConfig = { ...DEFAULT_LLM_CONFIG, apiKey: sessionKey };
        return memoryLlmConfig;
      }
      const parsed = JSON.parse(rawMeta) as Partial<CustomLLMConfig>;
      const preset = parsed.preset;
      if (!preset || (preset !== "offline" && !Object.hasOwn(LLM_PRESET_DEFAULTS, preset)) ||
          (preset !== "custom" && preset !== "local_onprem" && preset !== "offline" &&
            parsed.baseUrl !== LLM_PRESET_DEFAULTS[preset].baseUrl)) {
        this.setLLMConfig({ ...DEFAULT_LLM_CONFIG, preset: "offline" });
        return memoryLlmConfig;
      }
      memoryLlmConfig = {
        preset,
        baseUrl: parsed.baseUrl ?? DEFAULT_LLM_CONFIG.baseUrl,
        apiKey: sessionKey,
        model: parsed.model ?? DEFAULT_LLM_CONFIG.model,
        temperature: typeof parsed.temperature === "number" ? parsed.temperature : 0,
        maxToolRounds: typeof parsed.maxToolRounds === "number" ? parsed.maxToolRounds : 5,
      };
      return memoryLlmConfig;
    } catch {
      return memoryLlmConfig;
    }
  },

  setLLMConfig(next: CustomLLMConfig): void {
    memoryLlmConfig = next;
    try {
      const { apiKey, ...metaOnly } = next;
      window.localStorage.setItem(LLM_META_KEY, JSON.stringify(metaOnly));
      if (apiKey.trim()) {
        window.sessionStorage.setItem(LLM_SECRET_KEY, apiKey.trim());
      } else {
        window.sessionStorage.removeItem(LLM_SECRET_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  },

  clearLLMSecret(): CustomLLMConfig {
    const cleared: CustomLLMConfig = { ...this.getLLMConfig(), apiKey: "" };
    this.setLLMConfig(cleared);
    return cleared;
  },
};

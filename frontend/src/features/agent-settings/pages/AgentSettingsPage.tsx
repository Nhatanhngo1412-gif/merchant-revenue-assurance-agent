import { Eye, EyeOff, PlugZap, RotateCcw, Save, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useAgentConfig } from "../../../providers/AgentConfigProvider";
import { useI18n } from "../../../providers/I18nProvider";
import { ApiClientError } from "../../../shared/http/apiClient";
import {
  CustomLLMConfig,
  LLM_PRESET_DEFAULTS,
  LLMProviderPreset,
} from "../../../shared/storage/tokenStore";
import { CustomSelect, SelectOption } from "../../../shared/ui/CustomSelect";
import { PromptAndToolsInspector } from "../components/PromptAndToolsInspector";
import { useAgentSpec, useProbeLLMConnectionMutation } from "../hooks";
import { TestConnectionResponse } from "../types";

export function AgentSettingsPage() {
  const { locale, t } = useI18n();
  const vi = locale === "vi";
  const { llmConfig, previousConfig, saveLLMConfig, clearApiKey, handleUndo } = useAgentConfig();
  const specQuery = useAgentSpec();
  const probeMutation = useProbeLLMConnectionMutation();

  const [draft, setDraft] = useState<CustomLLMConfig>(llmConfig);
  const [showKey, setShowKey] = useState(false);
  const [probeResult, setProbeResult] = useState<TestConnectionResponse | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const presetOptions: SelectOption[] = useMemo(
    () =>
      vi
        ? [
            { value: "local_onprem", code: "Local", label: "Ollama / vLLM nội bộ" },
            { value: "openai", code: "OpenAI", label: "OpenAI" },
            { value: "gemini", code: "Gemini", label: "Google Gemini" },
            { value: "deepseek", code: "DeepSeek", label: "DeepSeek" },
            { value: "custom", code: "VPC", label: "Máy chủ tùy chỉnh" },
            { value: "offline", code: "Nội bộ", label: "Chế độ nội bộ (không cần API)" },
          ]
        : [
            { value: "local_onprem", code: "Local", label: "On-Prem Ollama / vLLM" },
            { value: "openai", code: "OpenAI", label: "OpenAI" },
            { value: "gemini", code: "Gemini", label: "Google Gemini" },
            { value: "deepseek", code: "DeepSeek", label: "DeepSeek" },
            { value: "custom", code: "VPC", label: "Custom Endpoint" },
            { value: "offline", code: "Built-in", label: "Built-in Mode (no API key)" },
          ],
    [vi],
  );

  useEffect(() => {
    setDraft(llmConfig);
  }, [llmConfig]);

  const isDirty =
    draft.preset !== llmConfig.preset ||
    draft.baseUrl !== llmConfig.baseUrl ||
    draft.apiKey !== llmConfig.apiKey ||
    draft.model !== llmConfig.model ||
    draft.temperature !== llmConfig.temperature ||
    draft.maxToolRounds !== llmConfig.maxToolRounds;

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const handlePresetChange = (preset: LLMProviderPreset) => {
    if (preset === "offline") {
      setDraft((prev) => ({ ...prev, preset: "offline" }));
      return;
    }
    const meta = LLM_PRESET_DEFAULTS[preset];
    setDraft((prev) => ({
      ...prev,
      preset,
      apiKey: prev.preset === preset ? prev.apiKey : "",
      baseUrl: preset === "custom" ? prev.baseUrl : meta.baseUrl,
      model: preset === "custom" ? prev.model : meta.defaultModel,
    }));
  };

  const handleSaveForm = (e: FormEvent) => {
    e.preventDefault();
    saveLLMConfig(draft);
    setStatusBanner({
      kind: "success",
      text:
        draft.preset === "offline"
          ? vi
            ? "Đã chuyển sang chế độ trợ lý nội bộ (chưa dùng khóa API ngoài)."
            : "Switched to built-in verification mode (no external API key used)."
          : vi
            ? `Đã lưu kết nối ${draft.model} (${draft.baseUrl}).`
            : `Saved connection for ${draft.model} (${draft.baseUrl}).`,
    });
    void specQuery.refetch();
  };

  const handleTestProbe = async () => {
    setStatusBanner(null);
    setProbeResult(null);
    saveLLMConfig(draft);
    try {
      const res = await probeMutation.mutateAsync({
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        model: draft.model,
        temperature: draft.temperature,
        maxToolRounds: draft.maxToolRounds,
      });
      setProbeResult(res);
      setStatusBanner({
        kind: "success",
        text: vi
          ? `Kết nối thành công tới ${res.responded_model} (${res.latency_ms}ms) · tool_calls: ${res.tool_calling_supported ? "CÓ" : "CHƯA GỌI"}.`
          : `Connected to ${res.responded_model} (${res.latency_ms}ms) · tool_calls: ${res.tool_calling_supported ? "YES" : "NONE"}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Không thể kết nối tới LLM Endpoint đã nhập."
            : "Could not connect to the configured LLM endpoint.";
      setStatusBanner({ kind: "error", text: msg });
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("settingsTitle")}</h1>
          <span className="meta-tag">
            {vi ? "Tùy chọn kết nối AI" : "AI Connection & Prompt Spec"}
          </span>
        </div>
        {previousConfig ? (
          <button type="button" className="btn btn-sm btn-has-icon" onClick={handleUndo}>
            <RotateCcw size={13} aria-hidden="true" />
            {vi ? "Hoàn tác" : "Undo"}
          </button>
        ) : null}
      </div>

      {statusBanner ? (
        <div className={`banner ${statusBanner.kind}`} role="alert">
          <span>{statusBanner.text}</span>
        </div>
      ) : null}

      <div className="split-grid">
        <form className="section-block form-grid" onSubmit={handleSaveForm}>
          <h2 className="section-title">
            {vi ? "Thông tin kết nối AI" : "LLM Endpoint Configuration"}
          </h2>

          <div className="field">
            <label className="field-label" htmlFor="llm-preset">
              <span>{vi ? "Nhà cung cấp / Chế độ chạy" : "Provider / Runtime Mode"}</span>
            </label>
            <CustomSelect
              id="llm-preset"
              value={draft.preset}
              options={presetOptions}
              onChange={(val) => handlePresetChange(val as LLMProviderPreset)}
              ariaLabel={vi ? "Nhà cung cấp / Chế độ chạy" : "Provider / Runtime Mode"}
              searchable={false}
              fullWidth
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="llm-base-url">
              <span>{vi ? "Địa chỉ API (Base URL)" : "API Base URL"}</span>
            </label>
            <input
              id="llm-base-url"
              name="llm_base_url"
              type="url"
              className="input mono"
              spellCheck={false}
              disabled={draft.preset === "offline"}
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              placeholder="https://api.openai.com/v1"
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="llm-api-key">
              <span>API Key</span>
            </label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                id="llm-api-key"
                name="llm_api_key"
                type={showKey ? "text" : "password"}
                className="input mono"
                style={{ flex: 1 }}
                spellCheck={false}
                disabled={draft.preset === "offline"}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={vi ? "sk-… hoặc AIza…" : "sk-… or AIza…"}
              />
              <button
                type="button"
                className="btn btn-icon"
                style={{ height: 34, width: 34 }}
                aria-label={
                  showKey
                    ? vi
                      ? "Ẩn API Key"
                      : "Hide API Key"
                    : vi
                      ? "Hiện API Key"
                      : "Show API Key"
                }
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 10 }}>
            <div className="field">
              <label className="field-label" htmlFor="llm-model-id">
                <span>Model ID</span>
              </label>
              <input
                id="llm-model-id"
                name="llm_model_id"
                type="text"
                className="input mono"
                spellCheck={false}
                disabled={draft.preset === "offline"}
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder="gpt-4o-mini"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-temp">
                <span>Temp</span>
              </label>
              <input
                id="llm-temp"
                type="number"
                step="0.1"
                min="0"
                max="1"
                className="input tabular"
                disabled={draft.preset === "offline"}
                value={draft.temperature}
                onChange={(e) =>
                  setDraft({ ...draft, temperature: Number(e.target.value) || 0 })
                }
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-rounds">
                <span>{vi ? "Vòng lặp" : "Max Rounds"}</span>
              </label>
              <input
                id="llm-rounds"
                type="number"
                min="1"
                max="8"
                className="input tabular"
                disabled={draft.preset === "offline"}
                value={draft.maxToolRounds}
                onChange={(e) =>
                  setDraft({ ...draft, maxToolRounds: Number(e.target.value) || 5 })
                }
              />
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
            <button type="submit" className="btn btn-primary btn-has-icon">
              <Save size={14} aria-hidden="true" />
              {vi ? "Lưu cấu hình" : "Save Settings"}
            </button>

            <button
              type="button"
              className="btn btn-has-icon"
              disabled={draft.preset === "offline" || probeMutation.isPending}
              onClick={() => void handleTestProbe()}
            >
              <PlugZap size={14} aria-hidden="true" />
              {probeMutation.isPending
                ? vi
                  ? "Đang kiểm tra…"
                  : "Testing…"
                : vi
                  ? "Kiểm tra kết nối AI"
                  : "Test AI Connection"}
            </button>

            {llmConfig.apiKey ? (
              <button
                type="button"
                className="btn btn-danger btn-has-icon"
                onClick={() => {
                  clearApiKey();
                  setStatusBanner({
                    kind: "success",
                    text: vi ? "Đã xóa API Key khỏi phiên." : "Cleared API Key from session.",
                  });
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                {vi ? "Xóa Key" : "Clear Key"}
              </button>
            ) : null}
          </div>

          {probeResult ? (
            <pre className="code-box" style={{ maxHeight: 180 }} translate="no">
              {JSON.stringify(probeResult, null, 2)}
            </pre>
          ) : null}
        </form>

        {specQuery.data ? <PromptAndToolsInspector spec={specQuery.data} /> : null}
      </div>
    </>
  );
}

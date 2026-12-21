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
  const { t } = useI18n();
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
    () => [
      {
        value: "local_onprem",
        code: "Local 100%",
        label: "Ollama / vLLM nội bộ Ngân hàng (0 dữ liệu ra ngoài)",
      },
      { value: "openai", code: "OpenAI", label: "OpenAI Official (GPT-4o mini / GPT-4.1 mini)" },
      { value: "gemini", code: "Gemini", label: "Google Gemini Official" },
      { value: "deepseek", code: "DeepSeek", label: "DeepSeek Official" },
      { value: "custom", code: "VPC / Tùy chỉnh", label: "Máy chủ tương thích OpenAI nội bộ" },
      { value: "offline", code: "Nội bộ Python", label: "Chạy nội bộ (không cần LLM)" },
    ],
    [],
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
          ? "Đã chuyển sang chế độ trợ lý nội bộ (chưa dùng khóa API ngoài)."
          : `Đã lưu kết nối ${draft.model} (${draft.baseUrl}).`,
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
        text: `Kết nối thành công tới ${res.responded_model} (${res.latency_ms}ms) · tool_calls: ${res.tool_calling_supported ? "CÓ" : "CHƯA GỌI"}.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Không thể kết nối tới LLM Endpoint đã nhập.";
      setStatusBanner({ kind: "error", text: msg });
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">{t("settingsTitle")}</h1>
          <span className="meta-tag">Tùy chọn kết nối AI</span>
        </div>
        {previousConfig ? (
          <button type="button" className="btn btn-sm btn-has-icon" onClick={handleUndo}>
            <RotateCcw size={13} aria-hidden="true" />
            Hoàn tác
          </button>
        ) : null}
      </div>

      {statusBanner ? (
        <div className={`banner ${statusBanner.kind}`} role="alert">
          <span>{statusBanner.text}</span>
        </div>
      ) : Boolean(specQuery.data?.model_parameters?.has_api_key) && !llmConfig.apiKey ? (
        <div className="banner success" role="status">
          <span>
            <strong>Trợ lý AI trên máy chủ đã sẵn sàng</strong>{" "}
            <span className="mono" translate="no">
              ({String(specQuery.data?.model_parameters?.active_model ?? draft.model)})
            </span>{" "}
            — dùng được ngay mà không cần nhập lại khóa. Muốn thử khóa riêng khác, bạn chỉ cần điền
            vào ô bên dưới.
          </span>
        </div>
      ) : draft.preset === "local_onprem" ? (
        <div className="banner success" role="status">
          <span>
            <strong>Chế độ 100% Local On-Premise cho Ngân hàng:</strong> Toàn bộ dữ liệu đối soát
            và LLM chạy trong hạ tầng nội bộ (Ollama / vLLM ·{" "}
            <span className="mono" translate="no">
              {draft.baseUrl}
            </span>
            ), <strong>0 byte dữ liệu rời khỏi mạng ngân hàng</strong> và không phụ thuộc API bên
            thứ 3.
          </span>
        </div>
      ) : draft.preset === "offline" ? (
        <div className="banner success" role="status">
          <span>
            <strong>Đang chạy chế độ nội bộ:</strong> Bạn chưa cần khóa API, hệ thống vẫn tra cứu đủ
            chứng từ. Khi có khóa OpenAI, Gemini hay máy chủ riêng, chọn nhà cung cấp bên dưới để nối
            vào.
          </span>
        </div>
      ) : null}

      <div className="split-grid">
        <form className="section-block form-grid" onSubmit={handleSaveForm}>
          <h2 className="section-title">Thông tin kết nối AI</h2>

          <div className="field">
            <label className="field-label" htmlFor="llm-preset">
              <span>Nhà cung cấp / Chế độ chạy</span>
            </label>
            <CustomSelect
              id="llm-preset"
              value={draft.preset}
              options={presetOptions}
              onChange={(val) => handlePresetChange(val as LLMProviderPreset)}
              ariaLabel="Nhà cung cấp / Chế độ chạy"
              searchable={false}
              fullWidth
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="llm-base-url">
              <span>Địa chỉ API (Base URL)</span>
              <span className="field-hint">Tự nối /chat/completions</span>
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
              <span className="field-hint">Chỉ lưu tạm trên trình duyệt, không gửi đi nơi khác</span>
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
                placeholder="sk-… hoặc AIza…"
              />
              <button
                type="button"
                className="btn btn-icon"
                style={{ height: 34, width: 34 }}
                aria-label={showKey ? "Ẩn API Key" : "Hiện API Key"}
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
                <span>Vòng lặp</span>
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
              Lưu cấu hình
            </button>

            <button
              type="button"
              className="btn btn-has-icon"
              disabled={draft.preset === "offline" || probeMutation.isPending}
              onClick={() => void handleTestProbe()}
            >
              <PlugZap size={14} aria-hidden="true" />
              {probeMutation.isPending ? "Đang kiểm tra…" : "Kiểm tra kết nối AI"}
            </button>

            {llmConfig.apiKey ? (
              <button
                type="button"
                className="btn btn-danger btn-has-icon"
                onClick={() => {
                  clearApiKey();
                  setStatusBanner({
                    kind: "success",
                    text: "Đã xóa API Key khỏi phiên.",
                  });
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                Xóa Key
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
        {specQuery.data?.system_prompt_owner_qa && (
          <details>
            <summary>System Prompt · Owner Q&amp;A</summary>
            <pre style={{ whiteSpace: "pre-wrap" }}>{specQuery.data.system_prompt_owner_qa}</pre>
          </details>
        )}
      </div>
    </>
  );
}

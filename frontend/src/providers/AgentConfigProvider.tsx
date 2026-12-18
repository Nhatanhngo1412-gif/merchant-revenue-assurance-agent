import { createContext, ReactNode, useContext, useState } from "react";
import { CustomLLMConfig, tokenStore } from "../shared/storage/tokenStore";

interface AgentConfigContextValue {
  llmConfig: CustomLLMConfig;
  previousConfig: CustomLLMConfig | null;
  isLiveConfigured: boolean;
  saveLLMConfig: (next: CustomLLMConfig) => void;
  clearApiKey: () => void;
  handleUndo: () => void;
}

const AgentConfigContext = createContext<AgentConfigContextValue | null>(null);

export function AgentConfigProvider({ children }: { children: ReactNode }) {
  const [llmConfig, setLlmConfig] = useState<CustomLLMConfig>(() => tokenStore.getLLMConfig());
  const [previousConfig, setPreviousConfig] = useState<CustomLLMConfig | null>(null);

  const saveLLMConfig = (next: CustomLLMConfig) => {
    setPreviousConfig(llmConfig);
    tokenStore.setLLMConfig(next);
    setLlmConfig(next);
  };

  const clearApiKey = () => {
    setPreviousConfig(llmConfig);
    const cleared = tokenStore.clearLLMSecret();
    setLlmConfig(cleared);
  };

  const handleUndo = () => {
    if (!previousConfig) return;
    tokenStore.setLLMConfig(previousConfig);
    setLlmConfig(previousConfig);
    setPreviousConfig(null);
  };

  const isLiveConfigured =
    llmConfig.preset !== "offline" && Boolean(llmConfig.apiKey && llmConfig.apiKey.trim().length > 4);

  return (
    <AgentConfigContext.Provider
      value={{
        llmConfig,
        previousConfig,
        isLiveConfigured,
        saveLLMConfig,
        clearApiKey,
        handleUndo,
      }}
    >
      {children}
    </AgentConfigContext.Provider>
  );
}

export function useAgentConfig(): AgentConfigContextValue {
  const ctx = useContext(AgentConfigContext);
  if (!ctx) throw new Error("useAgentConfig must be used inside AgentConfigProvider");
  return ctx;
}

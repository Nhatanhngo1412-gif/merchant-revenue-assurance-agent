import { describe, expect, it } from "vitest";
import { AgentSpecResponseSchema } from "../../src/features/agent-settings/types";
import { WorkspaceResponseSchema } from "../../src/features/reconciliation/types";
import { formatSignedExposureVnd, formatVnd } from "../../src/shared/format/vnd";
import { tokenStore } from "../../src/shared/storage/tokenStore";

describe("Integer VND Formatters & Token Store", () => {
  it("formats integer VND accurately in Vietnamese and English locales", () => {
    expect(formatVnd(418460, "vi")).toBe("418.460 ₫");
    expect(formatVnd(418460, "en")).toBe("418,460 VND");
    expect(formatSignedExposureVnd(0, "vi")).toBe("0 ₫");
    expect(formatSignedExposureVnd(418460, "vi")).toBe("+418.460 ₫");
    expect(formatSignedExposureVnd(-922807, "vi")).toBe("-922.807 ₫");
  });

  it("isolates custom LLM API key in sessionStorage while persisting non-secret metadata", () => {
    tokenStore.setLLMConfig({
      preset: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: "AIzaSyTestKey12345",
      model: "gemini-3.1-flash-lite",
      temperature: 0,
      maxToolRounds: 5,
    });

    expect(window.localStorage.getItem("revguard.llm_meta.v2")).not.toContain("AIzaSyTestKey12345");
    expect(tokenStore.getLLMConfig().apiKey).toBe("AIzaSyTestKey12345");

    const cleared = tokenStore.clearLLMSecret();
    expect(cleared.apiKey).toBe("");
    expect(tokenStore.getLLMConfig().model).toBe("gemini-3.1-flash-lite");
  });

  it("validates API payloads through strict Zod schemas", () => {
    const parsedSpec = AgentSpecResponseSchema.parse({
      prompt_version: "v2.0-hack4biz",
      rule_engine_version: "btc-v2.1-int-vnd",
      readonly_tools_count: 8,
      write_tools_count: 0,
      model_parameters: { temperature: 0 },
      system_prompt_investigation: "Bạn là RevGuard",
      system_prompt_advisory: "Tư vấn VPBank",
      tools: [
        {
          type: "function",
          function: {
            name: "tool_get_order",
            description: "Read order",
            parameters: { type: "object" },
          },
        },
      ],
      guardrails: [{ id: "GR-01", name: "Tenant Isolation", mechanism: "403" }],
    });
    expect(parsedSpec.readonly_tools_count).toBe(8);
    expect(() => WorkspaceResponseSchema.parse({ invalid: true })).toThrow();
  });
});

import { z } from "zod";

export const AgentToolSchemaItem = z.object({
  type: z.string(),
  function: z.object({
    name: z.string(),
    description: z.string(),
    parameters: z.record(z.unknown()),
  }),
});

export const AgentSpecResponseSchema = z.object({
  prompt_version: z.string(),
  rule_engine_version: z.string(),
  readonly_tools_count: z.number(),
  write_tools_count: z.number(),
  model_parameters: z.record(z.unknown()),
  system_prompt_investigation: z.string(),
  system_prompt_advisory: z.string(),
  system_prompt_owner_qa: z.string().optional(),
  tools: z.array(AgentToolSchemaItem),
  guardrails: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      mechanism: z.string(),
    }),
  ),
});

export const TestConnectionResponseSchema = z.object({
  ok: z.boolean(),
  endpoint: z.string(),
  requested_model: z.string(),
  responded_model: z.string(),
  latency_ms: z.number(),
  tool_calling_supported: z.boolean(),
  called_tools: z.array(z.string()),
  assistant_preview: z.string(),
  prompt_version: z.string(),
});

export type AgentSpecResponse = z.infer<typeof AgentSpecResponseSchema>;
export type TestConnectionResponse = z.infer<typeof TestConnectionResponseSchema>;

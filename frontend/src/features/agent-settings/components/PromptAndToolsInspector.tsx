import { ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../providers/I18nProvider";
import {
  trGuardrailMechanism,
  trToolDescription,
  trToolParameters,
} from "../../../shared/i18n/domainLabels";
import { AgentSpecResponse } from "../types";

type PromptVariant = "investigation" | "advisory" | "owner_qa";

export function PromptAndToolsInspector({ spec }: { spec: AgentSpecResponse }) {
  const { locale } = useI18n();
  const vi = locale === "vi";
  const [tab, setTab] = useState<"tools" | "prompt" | "guardrails">("tools");
  const [promptKind, setPromptKind] = useState<PromptVariant>("investigation");
  const [openTool, setOpenTool] = useState<string | null>(spec.tools[0]?.function.name ?? null);

  const activePromptText =
    promptKind === "advisory"
      ? spec.system_prompt_advisory
      : promptKind === "owner_qa" && spec.system_prompt_owner_qa
        ? spec.system_prompt_owner_qa
        : spec.system_prompt_investigation;

  return (
    <section className="section-block">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <h2 className="section-title">
          <ShieldCheck size={15} color="var(--brand-primary)" aria-hidden="true" />
          {vi ? "Phạm vi quyền của trợ lý AI" : "AI Agent Permission Scope"}
        </h2>
        <span className="prio-badge prio-P4">
          {vi
            ? `${spec.readonly_tools_count} nguồn chỉ đọc · ${spec.write_tools_count} quyền ghi`
            : `${spec.readonly_tools_count} read-only tools · ${spec.write_tools_count} write access`}
        </span>
      </div>

      <div
        className="seg-tabs"
        role="tablist"
        aria-label={vi ? "Thanh tra cấu hình Agent" : "Agent specification inspector"}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tools"}
          className={`seg-tab${tab === "tools" ? " is-active" : ""}`}
          onClick={() => setTab("tools")}
        >
          {vi ? "8 nguồn chỉ đọc" : "8 Read-Only Tools"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "prompt"}
          className={`seg-tab${tab === "prompt" ? " is-active" : ""}`}
          onClick={() => setTab("prompt")}
        >
          {vi ? "Hướng dẫn AI" : "System Prompts"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "guardrails"}
          className={`seg-tab${tab === "guardrails" ? " is-active" : ""}`}
          onClick={() => setTab("guardrails")}
        >
          {vi
            ? `${spec.guardrails.length} quy tắc an toàn`
            : `${spec.guardrails.length} Guardrails`}
        </button>
      </div>

      {tab === "tools" ? (
        <div className="trace-list">
          {spec.tools.map((tool, index) => {
            const name = tool.function.name;
            const isOpen = openTool === name;
            return (
              <div key={name} className="trace-item">
                <button
                  type="button"
                  className="trace-summary-btn"
                  aria-expanded={isOpen}
                  onClick={() => setOpenTool(isOpen ? null : name)}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {isOpen ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <code translate="no" style={{ fontWeight: 600 }}>
                      {index + 1}. {name}
                    </code>
                  </span>
                  <span style={{ fontSize: 11, color: "var(--brand-primary)", fontWeight: 600 }}>
                    {vi ? "Chỉ đọc" : "Read-only"}
                  </span>
                </button>
                {isOpen ? (
                  <div style={{ padding: "0 12px 10px" }}>
                    <p style={{ margin: "0 0 6px", fontSize: 12, color: "var(--fg-secondary)" }}>
                      {trToolDescription(name, tool.function.description, locale)}
                    </p>
                    <pre className="code-box" translate="no">
                      {JSON.stringify(trToolParameters(tool.function.parameters, locale), null, 2)}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {tab === "prompt" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-chip${promptKind === "investigation" ? " is-active" : ""}`}
              onClick={() => setPromptKind("investigation")}
            >
              {vi ? "Điều tra đơn hàng" : "Order Investigation"}
            </button>
            {spec.system_prompt_advisory ? (
              <button
                type="button"
                className={`btn btn-chip${promptKind === "advisory" ? " is-active" : ""}`}
                onClick={() => setPromptKind("advisory")}
              >
                {vi ? "Tư vấn 6 kênh" : "6-Channel Advisory"}
              </button>
            ) : null}
            {spec.system_prompt_owner_qa ? (
              <button
                type="button"
                className={`btn btn-chip${promptKind === "owner_qa" ? " is-active" : ""}`}
                onClick={() => setPromptKind("owner_qa")}
              >
                {vi ? "Hỏi đáp chủ quán" : "Owner Q&A"}
              </button>
            ) : null}
          </div>
          <pre className="code-box" style={{ maxHeight: 330 }}>
            {activePromptText}
          </pre>
        </div>
      ) : null}

      {tab === "guardrails" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {spec.guardrails.map((g) => (
            <div
              key={g.id}
              style={{
                padding: "8px 10px",
                background: "var(--bg-subtle)",
                borderRadius: "var(--radius-sm)",
                fontSize: 12,
              }}
            >
              <strong>
                <span className="mono" translate="no">
                  {g.id}
                </span>{" "}
                · {g.name}:
              </strong>{" "}
              <span style={{ color: "var(--fg-secondary)" }}>
                {trGuardrailMechanism(g.id, g.mechanism, locale)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

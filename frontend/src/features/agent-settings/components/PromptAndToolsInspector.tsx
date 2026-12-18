import { ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { AgentSpecResponse } from "../types";

export function PromptAndToolsInspector({ spec }: { spec: AgentSpecResponse }) {
  const [openTool, setOpenTool] = useState<string | null>(spec.tools[0]?.function.name ?? null);

  return (
    <section className="section-block">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h2 className="section-title">
          <ShieldCheck size={16} color="var(--brand-primary)" aria-hidden="true" />
          Đối chiếu Deliverable #8 (Prompt Engineering & 8 Read-Only Tools)
        </h2>
        <span className="prio-badge prio-P4" translate="no">
          {spec.prompt_version} · {spec.readonly_tools_count} READ / {spec.write_tools_count} WRITE
        </span>
      </div>

      <div>
        <span className="field-label" style={{ display: "block", marginBottom: 6 }}>
          System Prompt thực thi trong Code (`SYSTEM_PROMPT_INVESTIGATION`)
        </span>
        <pre className="code-box" style={{ maxHeight: 260, overflowY: "auto" }}>
          {spec.system_prompt_investigation}
        </pre>
      </div>

      <div>
        <span className="field-label" style={{ display: "block", marginBottom: 6 }}>
          8 OpenAI Function-Calling Tool Schemas (Khóa cứng 0 công cụ ghi)
        </span>
        <div className="trace-list">
          {spec.tools.map((tool, index) => {
            const name = tool.function.name;
            const isOpen = openTool === name;
            return (
              <div key={name} className="trace-item">
                <button
                  type="button"
                  className="trace-summary-btn"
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
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--brand-primary)" }}>
                    READ_ONLY
                  </span>
                </button>
                {isOpen ? (
                  <div style={{ padding: "0 12px 12px" }}>
                    <p style={{ margin: "0 0 8px", fontSize: 12.5, color: "var(--fg-secondary)" }}>
                      {tool.function.description}
                    </p>
                    <pre className="code-box" translate="no">
                      {JSON.stringify(tool.function.parameters, null, 2)}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <span className="field-label" style={{ display: "block", marginBottom: 6 }}>
          5 Lớp Guardrails Kiểm soát Sau LLM
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {spec.guardrails.map((g) => (
            <div
              key={g.id}
              style={{
                padding: "8px 10px",
                background: "var(--bg-subtle)",
                borderRadius: "var(--radius-sm)",
                fontSize: 12.5,
              }}
            >
              <strong>
                <span className="mono" translate="no">
                  {g.id}
                </span>{" "}
                · {g.name}:
              </strong>{" "}
              <span style={{ color: "var(--fg-secondary)" }}>{g.mechanism}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

import { ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { AgentSpecResponse } from "../types";

export function PromptAndToolsInspector({ spec }: { spec: AgentSpecResponse }) {
  const [tab, setTab] = useState<"tools" | "prompt" | "guardrails">("tools");
  const [openTool, setOpenTool] = useState<string | null>(spec.tools[0]?.function.name ?? null);
  const [openPrompt, setOpenPrompt] = useState<string | null>("investigation");

  const promptItems = [
    {
      id: "investigation",
      title: "System Prompt · Điều tra đối soát",
      tag: "Chính",
      content: spec.system_prompt_investigation,
    },
    ...(spec.system_prompt_advisory
      ? [
          {
            id: "advisory",
            title: "System Prompt · Phân tích & Tư vấn",
            tag: "Tư vấn",
            content: spec.system_prompt_advisory,
          },
        ]
      : []),
    ...(spec.system_prompt_owner_qa
      ? [
          {
            id: "owner_qa",
            title: "System Prompt · Owner Q&A",
            tag: "Hỏi đáp",
            content: spec.system_prompt_owner_qa,
          },
        ]
      : []),
  ];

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
          Phạm vi quyền của trợ lý AI
        </h2>
        <span className="prio-badge prio-P4">
          {spec.readonly_tools_count} nguồn chỉ đọc · {spec.write_tools_count} quyền ghi
        </span>
      </div>

      <div className="seg-tabs" role="tablist" aria-label="Thanh tra cấu hình Agent">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tools"}
          className={`seg-tab${tab === "tools" ? " is-active" : ""}`}
          onClick={() => setTab("tools")}
        >
          {spec.readonly_tools_count} nguồn chỉ đọc
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "prompt"}
          className={`seg-tab${tab === "prompt" ? " is-active" : ""}`}
          onClick={() => setTab("prompt")}
        >
          Hướng dẫn AI
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "guardrails"}
          className={`seg-tab${tab === "guardrails" ? " is-active" : ""}`}
          onClick={() => setTab("guardrails")}
        >
          {spec.guardrails.length} quy tắc an toàn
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
                    Chỉ đọc
                  </span>
                </button>
                {isOpen ? (
                  <div style={{ padding: "0 12px 10px" }}>
                    <p style={{ margin: "0 0 6px", fontSize: 12, color: "var(--fg-secondary)" }}>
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
      ) : null}

      {tab === "prompt" ? (
        <div className="trace-list">
          {promptItems.map((item) => {
            const isOpen = openPrompt === item.id;
            return (
              <div key={item.id} className="trace-item">
                <button
                  type="button"
                  className="trace-summary-btn"
                  aria-expanded={isOpen}
                  onClick={() => setOpenPrompt(isOpen ? null : item.id)}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {isOpen ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <span style={{ fontWeight: 600 }}>{item.title}</span>
                  </span>
                  <span style={{ fontSize: 11, color: "var(--brand-primary)", fontWeight: 600 }}>
                    {item.tag}
                  </span>
                </button>
                {isOpen ? (
                  <div style={{ padding: "0 12px 10px" }}>
                    <pre className="code-box" style={{ maxHeight: 330 }} translate="no">
                      {item.content}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })}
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
              <span style={{ color: "var(--fg-secondary)" }}>{g.mechanism}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

import {
  AlertTriangle,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAgentConfig } from "../../../providers/AgentConfigProvider";
import { ApiClientError } from "../../../shared/http/apiClient";
import { useOwnerQuestionMutation } from "../hooks";
import { OwnerQaResponse } from "../types";

interface RevGuardAssistantDockProps {
  merchantId: string;
  merchantName: string;
  isLiveConfigured: boolean;
  activeModel?: string;
}

interface ChatEntry {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  qa?: OwnerQaResponse;
}

const SUGGESTED_QUESTIONS = [
  "Sao tuần này tôi nhận ít tiền hơn?",
  "Đơn nào kẹt tiền cần đòi gấp?",
  "Kênh nào đang ngốn phí nhiều nhất?",
];

const THINKING_STEPS = [
  "Đang đọc sổ sách cửa hàng…",
  "Đang đối chiếu chứng từ & số liệu…",
  "Đang kiểm định 5 lớp an toàn…",
];

function RevGuardMiniCrest({ pulsing = false }: { pulsing?: boolean }) {
  return (
    <span className={`rg-crest-wrap${pulsing ? " is-pulsing" : ""}`} aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
        <defs>
          <linearGradient id="rg-chat-crest-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00B865" />
            <stop offset="55%" stopColor="#008248" />
            <stop offset="100%" stopColor="#045D56" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="8" fill="url(#rg-chat-crest-grad)" />
        <g fill="#E30613" stroke="#FFFFFF" strokeWidth="1.15" strokeLinejoin="round">
          <path d="M15.25 12.5L11.2 7.45C10.8 6.95 10 7.24 10 7.92V13.35C10 14.28 10.37 15.17 11.03 15.83L15.25 20.05V12.5Z" />
          <path d="M16.75 12.5L20.8 7.45C21.2 6.95 22 7.24 22 7.92V13.35C22 14.28 21.63 15.17 20.97 15.83L16.75 20.05V12.5Z" />
          <path d="M15.25 21.65L10.05 16.45C9.18 15.58 8 15.1 6.77 15.1H5.68C5.04 15.1 4.71 15.85 5.12 16.34L12.42 25.02C13.14 25.87 14.16 26.38 15.25 26.45V21.65Z" />
          <path d="M16.75 21.65L21.95 16.45C22.82 15.58 24 15.1 25.23 15.1H26.32C26.96 15.1 27.29 15.85 26.88 16.34L19.58 25.02C18.86 25.87 17.84 26.38 16.75 26.45V21.65Z" />
        </g>
      </svg>
    </span>
  );
}

export function RevGuardAssistantDock({
  merchantId,
  merchantName,
  isLiveConfigured,
  activeModel,
}: RevGuardAssistantDockProps) {
  const navigate = useNavigate();
  const { llmConfig } = useAgentConfig();
  const ownerQaMutation = useOwnerQuestionMutation(merchantId);

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!ownerQaMutation.isPending) {
      setThinkingIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % THINKING_STEPS.length);
    }, 1450);
    return () => window.clearInterval(timer);
  }, [ownerQaMutation.isPending]);

  // Reset conversation cleanly when switching merchant scope (GR-01 tenant boundary)
  useEffect(() => {
    setMessages([]);
  }, [merchantId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, ownerQaMutation.isPending, isOpen]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  const sendQuestion = async (rawQuestion: string) => {
    const qText = rawQuestion.trim();
    if (!qText || ownerQaMutation.isPending) return;
    setIsOpen(true);
    setInput("");
    const recentHistory = messages
      .filter((m): m is ChatEntry & { role: "user" | "assistant" } =>
        m.role === "user" || m.role === "assistant",
      )
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 500) }));
    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      text: qText,
    };
    setMessages((prev) => [...prev, userMsg]);
    try {
      const res = await ownerQaMutation.mutateAsync({
        merchantId,
        question: qText,
        history: recentHistory,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.plain_answer_vi,
          qa: res,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Chưa kết nối được trợ lý lúc này — bạn thử lại sau vài giây nhé.";
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          text: msg,
        },
      ]);
    }
  };

  // Allow any button on any page (e.g. Insights) to open the right-side chat dock directly
  useEffect(() => {
    const onOpenAssistant = (ev: Event) => {
      const detail = (ev as CustomEvent<{ question?: string }>).detail;
      setIsOpen(true);
      if (detail?.question) {
        void sendQuestion(detail.question);
      }
    };
    window.addEventListener("revguard:open-assistant", onOpenAssistant);
    return () => window.removeEventListener("revguard:open-assistant", onOpenAssistant);
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const displayModel =
    llmConfig.preset === "local_onprem"
      ? `Local 100% · ${llmConfig.model}`
      : isLiveConfigured
        ? (activeModel || llmConfig.model)
        : "Nội bộ Python";

  return (
    <>
      {!isOpen ? (
        <button
          type="button"
          className="rg-chat-fab"
          onClick={() => setIsOpen(true)}
          aria-label="Mở khung chat Trợ lý AI RevGuard"
        >
          <RevGuardMiniCrest pulsing={isLiveConfigured} />
          <span className="rg-chat-fab-text">
            <strong>Trợ lý AI</strong>
            <span className="rg-chat-fab-sub">
              <span
                className={`rg-status-dot${isLiveConfigured ? " is-live" : ""}`}
                aria-hidden="true"
              />
              {llmConfig.preset === "local_onprem" ? "Local 100%" : isLiveConfigured ? "Trực tiếp" : "Hỏi nhanh"}
            </span>
          </span>
          <MessageSquare size={15} className="rg-chat-fab-icon" aria-hidden="true" />
        </button>
      ) : null}

      {isOpen ? (
        <aside
          className="rg-chat-dock"
          aria-label="Khung chat Trợ lý AI RevGuard cho Chủ hộ kinh doanh"
        >
          <header className="rg-chat-header">
            <div className="rg-chat-header-brand">
              <RevGuardMiniCrest pulsing={ownerQaMutation.isPending} />
              <div className="rg-chat-header-meta">
                <div className="rg-chat-title-row">
                  <strong>Trợ lý RevGuard AI</strong>
                  <span className={`rg-chat-mode-pill${isLiveConfigured ? " is-live" : ""}`}>
                    <span className="rg-status-dot is-live" aria-hidden="true" />
                    {displayModel}
                  </span>
                </div>
                <span className="rg-chat-scope-line">
                  Đang xem sổ: <strong>{merchantName}</strong> ({merchantId})
                </span>
              </div>
            </div>
            <div className="rg-chat-header-actions">
              {messages.length > 0 ? (
                <button
                  type="button"
                  className="rg-icon-btn"
                  title="Xóa hội thoại"
                  aria-label="Xóa hội thoại"
                  onClick={() => setMessages([])}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                className="rg-icon-btn"
                title="Thu gọn khung chat"
                aria-label="Thu gọn khung chat"
                onClick={() => setIsOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="rg-chat-body" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="rg-chat-welcome">
                <div className="rg-chat-welcome-icon">
                  <Sparkles size={18} color="var(--brand-primary)" aria-hidden="true" />
                </div>
                <h3>Hỏi đáp dễ hiểu cho chủ cửa hàng</h3>
                <p>
                  Cứ hỏi tự nhiên bằng tiếng Việt — trợ lý đọc sổ sách thật của{" "}
                  <strong>{merchantName}</strong>, luôn dẫn mã chứng từ (<code>ORD-</code>,{" "}
                  <code>STL-</code>) và tự động kiểm tra số tiền trước khi trả lời.
                </p>
                <div className="rg-chat-suggestions">
                  <span className="rg-chat-suggestions-label">Gợi ý bấm nhanh (hoặc tự gõ bất kỳ câu nào):</span>
                  {SUGGESTED_QUESTIONS.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      className="rg-suggestion-chip"
                      disabled={ownerQaMutation.isPending}
                      onClick={() => void sendQuestion(sq)}
                    >
                      <span>{sq}</span>
                      <span className="rg-chip-arrow" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                if (m.role === "user") {
                  return (
                    <div key={m.id} className="rg-msg-row is-user">
                      <div className="rg-bubble is-user">{m.text}</div>
                    </div>
                  );
                }
                if (m.role === "error") {
                  return (
                    <div key={m.id} className="rg-msg-row is-assistant">
                      <div className="rg-bubble is-error">
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{m.text}</span>
                      </div>
                    </div>
                  );
                }
                const qa = m.qa;
                const intervened = (qa?.guardrail_checks ?? []).filter(
                  (g) => g.status === "intervened",
                );
                return (
                  <div key={m.id} className="rg-msg-row is-assistant">
                    <div className="rg-msg-avatar">
                      <RevGuardMiniCrest />
                    </div>
                    <div className="rg-bubble is-assistant">
                      <div className="rg-bubble-top">
                        <span className="rg-bubble-model">
                          {qa?.ai_mode === "live_tool_calling"
                            ? `AI trực tiếp · ${qa.llm_metadata.model}`
                            : "Sổ sách Python"}
                        </span>
                        {qa?.llm_metadata?.total_latency_ms ? (
                          <span className="mono rg-bubble-latency">
                            {(qa.llm_metadata.total_latency_ms / 1000).toFixed(1)}s
                          </span>
                        ) : null}
                      </div>

                      <p className="rg-bubble-main-text">{m.text}</p>

                      {qa?.period_comparison_vi ? (
                        <div className="rg-chat-callout is-info">
                          <strong>So sánh tuần:</strong> {qa.period_comparison_vi}
                        </div>
                      ) : null}

                      {qa?.action_tip_vi ? (
                        <div className="rg-chat-callout is-highlight">
                          <strong>Chú ý · Việc nên làm ngay:</strong> {qa.action_tip_vi}
                        </div>
                      ) : null}

                      {qa?.cited_record_ids && qa.cited_record_ids.length > 0 ? (
                        <div className="rg-chat-ids">
                          <span className="rg-chat-ids-label">Mã dẫn chứng:</span>
                          {qa.cited_record_ids.map((rid) =>
                            rid.startsWith("ORD-") ? (
                              <button
                                key={rid}
                                type="button"
                                className="rg-id-chip is-clickable"
                                translate="no"
                                title={`Mở hồ sơ đối soát đơn ${rid}`}
                                onClick={() => {
                                  setIsOpen(false);
                                  navigate(`/orders/${rid}`);
                                }}
                              >
                                {rid} ↗
                              </button>
                            ) : (
                              <code key={rid} className="rg-id-chip" translate="no">
                                {rid}
                              </code>
                            ),
                          )}
                        </div>
                      ) : null}

                      {qa?.guardrail_checks && qa.guardrail_checks.length > 0 ? (
                        <details
                          className={`rg-chat-guardrails${intervened.length > 0 ? " has-alert" : ""}`}
                          open={intervened.length > 0}
                        >
                          <summary>
                            <ShieldCheck size={13} aria-hidden="true" />
                            {intervened.length > 0
                              ? `Guardrail đã bắt & sửa ${intervened.length} lỗi AI (xem chi tiết)`
                              : `Đã kiểm tra an toàn ${qa.guardrail_checks.length}/${qa.guardrail_checks.length} lớp`}
                          </summary>
                          <div className="rg-chat-guard-list">
                            {qa.guardrail_checks.map((g) => (
                              <div
                                key={g.id}
                                className={`rg-chat-guard-item${g.status === "intervened" ? " is-intervened" : ""}`}
                              >
                                <strong>
                                  {g.id} · {g.name_vi}:
                                </strong>{" "}
                                <span>{g.detail_vi}</span>
                              </div>
                            ))}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}

            {ownerQaMutation.isPending ? (
              <div className="rg-msg-row is-assistant">
                <div className="rg-msg-avatar">
                  <RevGuardMiniCrest pulsing />
                </div>
                <div className="rg-bubble is-assistant rg-typing-bubble" role="status" aria-live="polite">
                  <div className="rg-thinking-row">
                    <span className="rg-thinking-orb" aria-hidden="true">
                      <Sparkles size={13} />
                    </span>
                    <span className="rg-thinking-label">{THINKING_STEPS[thinkingIdx]}</span>
                  </div>
                  <div className="rg-thinking-skeleton" aria-hidden="true">
                    <span className="rg-skel-line is-long" />
                    <span className="rg-skel-line is-short" />
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {messages.length > 0 ? (
            <div className="rg-chat-quick-bar">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  className="rg-quick-pill"
                  disabled={ownerQaMutation.isPending}
                  onClick={() => void sendQuestion(sq)}
                >
                  {sq}
                </button>
              ))}
            </div>
          ) : null}

          <form className="rg-chat-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              type="text"
              className="rg-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Hỏi bất kỳ điều gì về tiền về, phí, đơn kẹt…"
              aria-label="Nhập câu hỏi cho trợ lý AI RevGuard"
              disabled={ownerQaMutation.isPending}
            />
            <button
              type="submit"
              className="rg-chat-send-btn"
              disabled={ownerQaMutation.isPending || !input.trim()}
              aria-label="Gửi câu hỏi"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </form>
        </aside>
      ) : null}
    </>
  );
}

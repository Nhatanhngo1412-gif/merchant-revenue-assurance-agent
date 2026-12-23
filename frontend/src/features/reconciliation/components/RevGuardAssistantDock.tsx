import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAgentConfig } from "../../../providers/AgentConfigProvider";
import { useI18n } from "../../../providers/I18nProvider";
import { ApiClientError } from "../../../shared/http/apiClient";
import { trGuardrailDetail, trGuardrailName, trOwnerAnswer } from "../../../shared/i18n/domainLabels";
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

const SUGGESTED_QUESTIONS: Record<"vi" | "en", string[]> = {
  vi: [
    "Sao tuần này tôi nhận ít tiền hơn?",
    "Đơn nào kẹt tiền cần đòi gấp?",
    "Kênh nào đang ngốn phí nhiều nhất?",
  ],
  en: [
    "Why did I receive less cash this week?",
    "Which overdue orders need urgent follow-up?",
    "Which channel charges the highest effective fee?",
  ],
};

const THINKING_STEPS: Record<"vi" | "en", string[]> = {
  vi: [
    "Đang đọc sổ sách cửa hàng…",
    "Đang đối chiếu chứng từ & số liệu…",
    "Đang kiểm định 5 lớp an toàn…",
  ],
  en: [
    "Reading store ledger…",
    "Cross-checking records & figures…",
    "Verifying 5 safety guardrails…",
  ],
};

function RevGuardMiniCrest({ size = 24 }: { size?: number }) {
  const gradId = useId();
  return (
    <span className="rg-crest-wrap" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <defs>
          <linearGradient
            id={gradId}
            x1="2"
            y1="2"
            x2="30"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#00B865" />
            <stop offset="55%" stopColor="#008248" />
            <stop offset="100%" stopColor="#045D56" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="8" fill={`url(#${gradId})`} />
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
  const { locale } = useI18n();
  const vi = locale === "vi";
  const { llmConfig } = useAgentConfig();
  const ownerQaMutation = useOwnerQuestionMutation(merchantId);

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [openGuardIds, setOpenGuardIds] = useState<Record<string, boolean>>({});
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeThinkingList = THINKING_STEPS[locale];
  const activeSuggestions = SUGGESTED_QUESTIONS[locale];

  useEffect(() => {
    if (!ownerQaMutation.isPending) {
      setThinkingIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % activeThinkingList.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeThinkingList.length, ownerQaMutation.isPending]);

  useEffect(() => {
    setMessages([]);
  }, [merchantId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, ownerQaMutation.isPending, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    inputRef.current?.focus();
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !document.querySelector("dialog[open]")) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const sendQuestion = async (rawQuestion: string) => {
    const qText = rawQuestion.trim();
    if (!qText || ownerQaMutation.isPending) return;
    setIsOpen(true);
    setInput("");
    const recentHistory = messages
      .filter(
        (m): m is ChatEntry & { role: "user" | "assistant" } =>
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
          text: trOwnerAnswer(res, locale).answer,
          qa: res,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : vi
            ? "Chưa kết nối được trợ lý lúc này. Bạn thử lại sau vài giây nhé."
            : "Assistant temporarily unavailable. Please try again in a few seconds.";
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

  useEffect(() => {
    const onOpenAssistant = (ev: Event) => {
      const detail = (ev as CustomEvent<{ question?: string }>).detail;
      setIsOpen(true);
      if (detail?.question) {
        void sendQuestion(detail.question);
      }
    };
    const onCloseAssistant = () => setIsOpen(false);
    window.addEventListener("revguard:open-assistant", onOpenAssistant);
    window.addEventListener("revguard:close-assistant", onCloseAssistant);
    return () => {
      window.removeEventListener("revguard:open-assistant", onOpenAssistant);
      window.removeEventListener("revguard:close-assistant", onCloseAssistant);
    };
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const liveModelLabel =
    llmConfig.preset === "local_onprem"
      ? llmConfig.model
      : isLiveConfigured
        ? activeModel || llmConfig.model
        : "";

  return (
    <>
      {!isOpen ? (
        <button
          type="button"
          className="rg-chat-fab"
          onClick={() => setIsOpen(true)}
          aria-label={
            vi ? "Mở khung chat Trợ lý AI RevGuard" : "Open RevGuard AI Assistant chat"
          }
        >
          <RevGuardMiniCrest size={20} />
          <span className="rg-chat-fab-label">
            {vi ? "Hỏi đáp sổ sách" : "Ask ledger"}
          </span>
          <span
            className={`rg-status-dot${isLiveConfigured ? " is-live" : ""}`}
            aria-hidden="true"
          />
        </button>
      ) : null}

      {isOpen ? (
        <aside
          className="rg-chat-dock"
          aria-label={
            vi
              ? "Khung chat Trợ lý AI RevGuard cho Chủ hộ kinh doanh"
              : "RevGuard AI Assistant for Store Owners"
          }
        >
          <header className="rg-chat-header">
            <div className="rg-chat-header-brand">
              <RevGuardMiniCrest size={24} />
              <div className="rg-chat-header-meta">
                <div className="rg-chat-title-row">
                  <strong>{vi ? "Trợ lý RevGuard" : "RevGuard Assistant"}</strong>
                </div>
                <span className="rg-chat-scope-line">
                  <strong>{merchantName}</strong> · <span className="mono" translate="no">{merchantId}</span>
                  {liveModelLabel ? (
                    <span className="mono" translate="no"> · {liveModelLabel}</span>
                  ) : null}
                </span>
              </div>
            </div>
            <div className="rg-chat-header-actions">
              {messages.length > 0 ? (
                <button
                  type="button"
                  className="rg-icon-btn"
                  title={vi ? "Xóa hội thoại" : "Clear conversation"}
                  aria-label={vi ? "Xóa hội thoại" : "Clear conversation"}
                  onClick={() => setMessages([])}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                className="rg-icon-btn"
                title={vi ? "Thu gọn khung chat" : "Close chat"}
                aria-label={vi ? "Thu gọn khung chat" : "Close chat"}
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
                  <MessageSquare size={16} color="var(--brand-primary)" aria-hidden="true" />
                </div>
                <h3>
                  {vi
                    ? `Hỏi sổ đối soát ${merchantName}`
                    : `Ask ${merchantName} ledger`}
                </h3>
                <div className="rg-chat-suggestions">
                  <span className="rg-chat-suggestions-label">
                    {vi ? "Câu hỏi gợi ý:" : "Suggested questions:"}
                  </span>
                  {activeSuggestions.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      className="rg-suggestion-chip"
                      disabled={ownerQaMutation.isPending}
                      onClick={() => void sendQuestion(sq)}
                    >
                      <span>{sq}</span>
                      <span className="rg-chip-arrow" aria-hidden="true">
                        →
                      </span>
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
                const qaCopy = qa ? trOwnerAnswer(qa, locale) : null;
                const intervened = (qa?.guardrail_checks ?? []).filter(
                  (g) => g.status === "intervened",
                );
                const isGuardOpen = openGuardIds[m.id] ?? intervened.length > 0;
                return (
                  <div key={m.id} className="rg-msg-row is-assistant">
                    <div className="rg-msg-avatar">
                      <RevGuardMiniCrest size={22} />
                    </div>
                    <div className="rg-bubble is-assistant">
                      <div className="rg-bubble-top">
                        <span className="rg-bubble-model">
                          {qa?.ai_mode === "live_tool_calling"
                            ? `RevGuard · ${qa.llm_metadata.model}`
                            : vi
                              ? "Đối chiếu chứng từ"
                              : "Verified Ledger"}
                        </span>
                        {qa?.llm_metadata?.total_latency_ms ? (
                          <span className="mono rg-bubble-latency">
                            {(qa.llm_metadata.total_latency_ms / 1000).toFixed(1)}s
                          </span>
                        ) : null}
                      </div>

                      <p className="rg-bubble-main-text">{m.text}</p>

                      {qaCopy?.periodComparison ? (
                        <div className="rg-chat-callout is-info">
                          <strong>{vi ? "So sánh tuần:" : "Weekly comparison:"}</strong>{" "}
                          {qaCopy.periodComparison.replace(/\s*—\s*/g, " · ")}
                        </div>
                      ) : null}

                      {qaCopy?.actionTip ? (
                        <div className="rg-chat-callout is-highlight">
                          <strong>{vi ? "Việc nên làm ngay:" : "Recommended next step:"}</strong>{" "}
                          {qaCopy.actionTip.replace(/\s*—\s*/g, " · ")}
                        </div>
                      ) : null}

                      {qa?.cited_record_ids && qa.cited_record_ids.length > 0 ? (
                        <div className="rg-chat-ids">
                          <span className="rg-chat-ids-label">
                            {vi ? "Mã dẫn chứng:" : "Cited records:"}
                          </span>
                          {qa.cited_record_ids.map((rid) =>
                            rid.startsWith("ORD-") ? (
                              <button
                                key={rid}
                                type="button"
                                className="rg-id-chip is-clickable"
                                translate="no"
                                title={
                                  vi
                                    ? `Mở hồ sơ đối soát đơn ${rid}`
                                    : `Open reconciliation detail for ${rid}`
                                }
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
                        <div
                          className={`rg-chat-guardrails${intervened.length > 0 ? " has-alert" : ""}`}
                        >
                          <button
                            type="button"
                            className="rg-chat-guard-toggle"
                            aria-expanded={isGuardOpen}
                            onClick={() =>
                              setOpenGuardIds((prev) => ({
                                ...prev,
                                [m.id]: !isGuardOpen,
                              }))
                            }
                          >
                            <span>
                              <ShieldCheck size={13} aria-hidden="true" />
                              {intervened.length > 0
                                ? vi
                                  ? `Guardrail đã chặn & chỉnh ${intervened.length} lệch số liệu`
                                  : `Guardrails corrected ${intervened.length} figure mismatch`
                                : vi
                                  ? `Đã kiểm định an toàn ${qa.guardrail_checks.length}/${qa.guardrail_checks.length} lớp`
                                  : `Passed ${qa.guardrail_checks.length}/${qa.guardrail_checks.length} safety checks`}
                            </span>
                            {isGuardOpen ? (
                              <ChevronDown size={13} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={13} aria-hidden="true" />
                            )}
                          </button>
                          {isGuardOpen ? (
                            <div className="rg-chat-guard-list">
                              {qa.guardrail_checks.map((g) => (
                                <div
                                  key={g.id}
                                  className={`rg-chat-guard-item${g.status === "intervened" ? " is-intervened" : ""}`}
                                >
                                  <strong>
                                    {g.id} · {trGuardrailName(g.id, g.name_vi, locale)}:
                                  </strong>{" "}
                                  <span>{trGuardrailDetail(g.id, g.detail_vi, g.detail_en, locale)}</span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}

            {ownerQaMutation.isPending ? (
              <div className="rg-msg-row is-assistant">
                <div className="rg-msg-avatar">
                  <RevGuardMiniCrest size={22} />
                </div>
                <div
                  className="rg-bubble is-assistant rg-typing-bubble"
                  role="status"
                  aria-live="polite"
                >
                  <div className="rg-thinking-row">
                    <span className="rg-thinking-dot" aria-hidden="true" />
                    <span className="rg-thinking-label">
                      {activeThinkingList[thinkingIdx % activeThinkingList.length]}
                    </span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {messages.length > 0 ? (
            <div className="rg-chat-quick-bar">
              {activeSuggestions.map((sq) => (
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
            <label htmlFor="rg-owner-chat-input" className="rg-chat-form-label">
              {vi ? "Đặt câu hỏi cho sổ đối soát" : "Ask the store ledger"}
            </label>
            <div className="rg-chat-form-row">
              <input
                id="rg-owner-chat-input"
                ref={inputRef}
                type="text"
                className="rg-chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  vi
                    ? "Ví dụ: tuần này tiền về bao nhiêu, đơn nào kẹt?"
                    : "E.g. How much settled this week, which orders are stuck?"
                }
                disabled={ownerQaMutation.isPending}
              />
              <button
                type="submit"
                className="rg-chat-send-btn"
                disabled={ownerQaMutation.isPending || !input.trim()}
                aria-label={vi ? "Gửi câu hỏi" : "Send question"}
              >
                <Send size={15} aria-hidden="true" />
              </button>
            </div>
          </form>
        </aside>
      ) : null}
    </>
  );
}

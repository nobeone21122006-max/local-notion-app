// src/components/AiChatDrawer.tsx
// Nút & khung Chat AI nhanh dùng chung toàn app (Gemini Free + Groq Free, hỗ trợ streaming & tiếng Việt IME).

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Square,
  Trash2,
  X,
  Copy,
  Check,
  Settings,
  Lock,
} from 'lucide-react';
import {
  AI_PROVIDER_LABELS,
  AiServiceError,
  getConfiguredAiProviders,
  runAiTask,
  type AiChatMessage,
  type AiProvider,
  type AiRouteChoice,
} from '../services/aiService';
import {
  getSessionPrivacyKey,
  subscribePrivacyLock,
  unlockPrivacyPin,
} from '../utils/privacyCrypto';
import { AiSafeText } from './AiSafeText';

interface DisplayMessage extends AiChatMessage {
  id: string;
  provider?: AiProvider;
  model?: string;
  usedFallback?: boolean;
}

interface AiChatDrawerProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  contextLabel?: string;
  contextText?: string;
  isMobile?: boolean;
}

const MAX_HISTORY_MESSAGES = 12;

export function AiChatDrawer({
  isOpen,
  onToggle,
  onClose,
  onOpenSettings,
  contextLabel,
  contextText,
  isMobile = false,
}: AiChatDrawerProps) {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [providerChoice, setProviderChoice] = useState<AiRouteChoice>('auto');
  const [includeContext, setIncludeContext] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [hasKey, setHasKey] = useState(() => {
    const c = getConfiguredAiProviders();
    return c.gemini || c.groq || c.cloudflare;
  });
  const [isUnlocked, setIsUnlocked] = useState(() =>
    Boolean(getSessionPrivacyKey())
  );
  const [pinInput, setPinInput] = useState('');
  const [pinErr, setPinErr] = useState<string | null>(null);

  const isComposingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribePrivacyLock(() => {
      setIsUnlocked(Boolean(getSessionPrivacyKey()));
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      const c = getConfiguredAiProviders();
      setHasKey(c.gemini || c.groq || c.cloudflare);
      setIsUnlocked(Boolean(getSessionPrivacyKey()));
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleQuickUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr(null);
    try {
      await unlockPrivacyPin(pinInput);
      setPinInput('');
      setIsUnlocked(true);
      setError(null);
    } catch (err) {
      setPinErr(err instanceof Error ? err.message : 'Sai mã PIN.');
    }
  };

  const stopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || streaming) return;

    const userMsg: DisplayMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const placeholder: DisplayMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholder]);
    setInput('');
    setError(null);
    setFallbackNote(null);
    setStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const apiMessages: AiChatMessage[] = nextHistory
      .slice(-MAX_HISTORY_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content }));

    const systemParts = [
      'Bạn là trợ lý AI cá nhân thông minh trong ứng dụng Local Notion. Trả lời bằng tiếng Việt rõ ràng, súc tích và hữu ích.',
    ];
    if (includeContext && contextText?.trim()) {
      systemParts.push(
        `Ngữ cảnh hiện tại của người dùng (${contextLabel || 'trang đang mở'}):\n${contextText.trim().slice(0, 2500)}`
      );
    }

    try {
      const res = await runAiTask({
        task: 'chat',
        preferredProvider: providerChoice,
        systemInstruction: systemParts.join('\n\n'),
        messages: apiMessages,
        signal: controller.signal,
        onProviderSelected: (info) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    provider: info.provider,
                    model: info.model,
                    usedFallback: info.usedFallback,
                  }
                : m
            )
          );
        },
        onToken: (_delta, full) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: full } : m))
          );
        },
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: res.text,
                provider: res.provider,
                model: res.model,
                usedFallback: res.usedFallback,
              }
            : m
        )
      );
      if (res.fallbackReason) {
        setFallbackNote(res.fallbackReason);
      }
    } catch (err) {
      if (err instanceof AiServiceError && err.code === 'ABORTED') {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && !m.content.trim()))
        );
        return;
      }
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantId && !m.content.trim()))
      );
      setError(
        err instanceof Error ? err.message : 'Không thể nhận phản hồi từ AI.'
      );
      if (err instanceof AiServiceError && err.code === 'LOCKED') {
        setIsUnlocked(false);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  };

  const handleCopyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <button
        type="button"
        className={`ai-fab-btn ${isOpen ? 'active' : ''} ${isMobile ? 'mobile' : ''}`}
        onClick={onToggle}
        title="Trợ lý AI nhanh (Ctrl+Shift+A)"
        aria-label="Mở khung Chat AI nhanh"
      >
        <Sparkles size={16} />
        <span>AI</span>
      </button>

      {isOpen && (
        <aside
          className={`ai-chat-drawer ${isMobile ? 'mobile' : ''}`}
          aria-label="Chat AI nhanh"
        >
          <div className="ai-chat-header">
            <div className="ai-chat-title">
              <Sparkles size={15} />
              <strong>Chat AI nhanh</strong>
            </div>
            <div className="ai-chat-header-actions">
              <select
                className="task-mini-select"
                value={providerChoice}
                onChange={(e) =>
                  setProviderChoice(e.target.value as AiRouteChoice)
                }
                aria-label="Chọn nhà cung cấp AI cho Chat"
              >
                <option value="auto">Tự động (Groq → CF → Gemini)</option>
                <option value="groq">Groq</option>
                <option value="cloudflare">Cloudflare AI</option>
                <option value="gemini">Gemini</option>
              </select>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    stopStream();
                    setMessages([]);
                    setError(null);
                    setFallbackNote(null);
                  }}
                  title="Xóa cuộc trò chuyện"
                  aria-label="Xóa cuộc trò chuyện"
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={onOpenSettings}
                title="Cài đặt API key Gemini & Groq"
                aria-label="Cài đặt API key Gemini & Groq"
              >
                <Settings size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                title="Đóng (Esc)"
                aria-label="Đóng khung Chat AI"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {contextText?.trim() && (
            <label className="ai-chat-context-bar">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
              />
              <span>
                Kèm ngữ cảnh: <strong>{contextLabel || 'Trang đang mở'}</strong>
              </span>
            </label>
          )}

          {!hasKey ? (
            <div className="ai-chat-gate">
              <Sparkles size={24} />
              <p>
                Chưa có API key Gemini hoặc Groq. Thêm key miễn phí (mã hóa E2EE
                bằng mã PIN) để bắt đầu trò chuyện.
              </p>
              <button
                type="button"
                className="btn-next-pill"
                onClick={onOpenSettings}
              >
                <Settings size={13} /> Cấu hình Gemini &amp; Groq
              </button>
            </div>
          ) : !isUnlocked ? (
            <form className="ai-chat-gate" onSubmit={handleQuickUnlock}>
              <Lock size={22} />
              <p>Nhập mã PIN riêng tư để giải mã API key trong phiên này:</p>
              <div className="ai-pin-gate-row">
                <input
                  type="password"
                  className="modal-input"
                  placeholder="Nhập mã PIN riêng tư..."
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  autoComplete="off"
                  required
                />
                <button type="submit" className="cal-btn primary">
                  Mở khóa
                </button>
              </div>
              {pinErr && <div className="sim-warn">{pinErr}</div>}
            </form>
          ) : (
            <>
              <div className="ai-chat-messages">
                {messages.length === 0 ? (
                  <div className="ai-chat-empty">
                    <p>Hỏi nhanh bất cứ điều gì — mặc định chạy Groq / Cloudflare AI trước và chỉ dự phòng sang Gemini cuối cùng.</p>
                    <div className="ai-chat-suggestions">
                      {[
                        'Gợi ý kế hoạch làm việc tập trung 2 tiếng tới',
                        'Giúp mình tóm tắt ý tưởng thành 5 gạch đầu dòng',
                        'Cho mình 3 câu hỏi tự vấn cuối ngày',
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="ai-suggestion-pill"
                          onClick={() => setInput(suggestion)}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`ai-chat-msg ${m.role}`}>
                      <div className="ai-chat-msg-bubble">
                        {m.role === 'assistant' ? (
                          m.content ? (
                            <AiSafeText text={m.content} />
                          ) : (
                            <span className="ai-thinking-dots">Đang suy nghĩ...</span>
                          )
                        ) : (
                          <div className="ai-user-text">{m.content}</div>
                        )}
                      </div>
                      {m.role === 'assistant' && m.content && (
                        <div className="ai-chat-msg-meta">
                          {m.provider && (
                            <span className="ai-provider-badge subtle">
                              {AI_PROVIDER_LABELS[m.provider]}
                              {m.usedFallback ? ' (dự phòng)' : ''}
                            </span>
                          )}
                          <button
                            type="button"
                            className="ai-mini-link-btn"
                            onClick={() => void handleCopyMessage(m.id, m.content)}
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check size={11} /> Đã chép
                              </>
                            ) : (
                              <>
                                <Copy size={11} /> Chép
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {fallbackNote && (
                <div className="ai-fallback-banner compact">{fallbackNote}</div>
              )}

              {error && (
                <div className="ai-error-banner compact">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="ai-mini-link-btn"
                    onClick={onOpenSettings}
                  >
                    Cài đặt
                  </button>
                </div>
              )}

              <div className="ai-chat-input-bar">
                <textarea
                  className="ai-chat-textarea"
                  lang="vi"
                  rows={2}
                  value={input}
                  placeholder="Nhập câu hỏi (Enter để gửi, Shift+Enter xuống dòng)..."
                  onCompositionStart={() => {
                    isComposingRef.current = true;
                  }}
                  onCompositionEnd={() => {
                    isComposingRef.current = false;
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !isComposingRef.current &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  onChange={(e) => setInput(e.target.value)}
                />
                {streaming ? (
                  <button
                    type="button"
                    className="ai-send-btn stop"
                    onClick={stopStream}
                    title="Dừng tạo phản hồi"
                    aria-label="Dừng tạo phản hồi"
                  >
                    <Square size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ai-send-btn"
                    disabled={!input.trim()}
                    onClick={() => void handleSend()}
                    title="Gửi tin nhắn"
                    aria-label="Gửi tin nhắn"
                  >
                    <Send size={14} />
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      )}
    </>
  );
}

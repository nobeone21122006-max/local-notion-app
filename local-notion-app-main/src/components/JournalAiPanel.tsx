// src/components/JournalAiPanel.tsx
// Trợ lý AI riêng cho Nhật ký: tóm tắt ngày, phản hồi cảm xúc, rút bài học & gợi ý 3 điểm sáng.

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  HeartHandshake,
  Lightbulb,
  BookOpenCheck,
  Square,
  Copy,
  Check,
  PlusCircle,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { MOOD_META, type JournalEntry } from '../db';
import {
  AI_PROVIDER_LABELS,
  AiServiceError,
  runAiTask,
  type AiProvider,
  type AiRouteChoice,
} from '../services/aiService';
import { AiSafeText } from './AiSafeText';

type JournalAiMode = 'summary' | 'empathy' | 'highlights';

interface JournalAiPanelProps {
  entry: JournalEntry;
  highlights: string;
  content: string;
  onAppendHighlights: (text: string) => void;
  onAppendContent: (text: string) => void;
  onOpenSettings?: () => void;
}

export function JournalAiPanel({
  entry,
  highlights,
  content,
  onAppendHighlights,
  onAppendContent,
  onOpenSettings,
}: JournalAiPanelProps) {
  const [mode, setMode] = useState<JournalAiMode | null>(null);
  const [providerChoice, setProviderChoice] = useState<AiRouteChoice>('auto');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorNeedsSettings, setErrorNeedsSettings] = useState(false);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [activeMeta, setActiveMeta] = useState<{
    provider: AiProvider;
    model: string;
    usedFallback: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [insertedMsg, setInsertedMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Hủy stream & xóa kết quả cũ khi đổi ngày nhật ký
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setOutput('');
    setError(null);
    setFallbackNote(null);
    setActiveMeta(null);
    setInsertedMsg(null);
    setMode(null);
  }, [entry.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const runReflection = async (nextMode: JournalAiMode) => {
    const moodInfo = MOOD_META[entry.mood] || MOOD_META.neutral;
    const inboxText = (entry.inboxItems || [])
      .map((i) => `- [${i.done ? 'x' : ' '}] ${i.text}`)
      .join('\n');

    if (!highlights.trim() && !content.trim() && !inboxText) {
      setError(
        'Hãy viết vài dòng nhật ký hoặc ý tưởng trong ngày trước khi nhờ AI phân tích nhé.'
      );
      setErrorNeedsSettings(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setMode(nextMode);
    setLoading(true);
    setOutput('');
    setError(null);
    setErrorNeedsSettings(false);
    setFallbackNote(null);
    setInsertedMsg(null);

    const journalContext = [
      `Ngày: ${entry.date}`,
      `Tâm trạng: ${moodInfo.emoji} ${moodInfo.label}`,
      `Giấc ngủ: ${entry.sleepHours} giờ | Năng lượng: ${entry.energy ?? 3}/5 | Căng thẳng: ${entry.stress ?? 2}/5`,
      highlights.trim() ? `3 điều tốt đẹp:\n${highlights.trim()}` : '',
      content.trim() ? `Nhật ký tự do:\n${content.trim()}` : '',
      inboxText ? `Hộp thư ý tưởng trong ngày:\n${inboxText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    let prompt = '';
    if (nextMode === 'summary') {
      prompt = `${journalContext}\n\nHãy giúp mình:\n1. Tóm tắt ngắn gọn ngày hôm nay (2–3 câu).\n2. Rút ra 2–3 bài học / điểm cần điều chỉnh.\n3. Gợi ý 2 hành động nhỏ, thiết thực cho ngày mai.`;
    } else if (nextMode === 'empathy') {
      prompt = `${journalContext}\n\nHãy đọc nhật ký với sự đồng cảm chân thành (như một người bạn hiểu chuyện & coach tinh thần): công nhận cảm xúc hôm nay, nhận xét nhẹ nhàng về mối liên hệ giữa giấc ngủ/năng lượng/stress nếu có, và gửi 1 câu hỏi gợi mở giúp mình bình tĩnh hơn.`;
    } else {
      prompt = `${journalContext}\n\nDựa trên những gì đã diễn ra hôm nay, hãy gợi ý đúng 3 dòng ngắn gọn (mỗi dòng bắt đầu bằng "- ") cho mục "3 điều tốt đẹp / Điểm sáng hôm nay". Không thêm lời dẫn đầu hoặc kết thúc.`;
    }

    try {
      const res = await runAiTask({
        task: 'journal_reflect',
        preferredProvider: providerChoice,
        systemInstruction:
          'Bạn là người đồng hành viết nhật ký tinh tế, ấm áp và khách quan. Luôn trả lời bằng tiếng Việt tự nhiên, không phán xét, không sáo rỗng.',
        messages: [{ role: 'user', content: prompt }],
        maxOutputTokens: nextMode === 'highlights' ? 300 : 900,
        signal: controller.signal,
        onProviderSelected: (info) => setActiveMeta(info),
        onToken: (_delta, full) => setOutput(full),
      });
      setOutput(res.text);
      setActiveMeta({
        provider: res.provider,
        model: res.model,
        usedFallback: res.usedFallback,
      });
      if (res.fallbackReason) {
        setFallbackNote(res.fallbackReason);
      }
    } catch (err) {
      if (err instanceof AiServiceError && err.code === 'ABORTED') {
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Không thể phân tích nhật ký.'
      );
      if (
        err instanceof AiServiceError &&
        (err.code === 'MISSING_KEY' ||
          err.code === 'LOCKED' ||
          err.code === 'INVALID_KEY')
      ) {
        setErrorNeedsSettings(true);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!output.trim()) return;
    try {
      await navigator.clipboard.writeText(output.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="journal-ai-box">
      <div className="journal-ai-head">
        <div className="journal-ai-title">
          <Sparkles size={14} />
          <strong>Trợ lý AI Nhật ký</strong>
          {activeMeta && (
            <span className="ai-provider-badge">
              {AI_PROVIDER_LABELS[activeMeta.provider]} · {activeMeta.model}
              {activeMeta.usedFallback ? ' (dự phòng)' : ''}
            </span>
          )}
        </div>
        <select
          className="task-mini-select"
          value={providerChoice}
          onChange={(e) => setProviderChoice(e.target.value as AiRouteChoice)}
          aria-label="Chọn nhà cung cấp AI cho Nhật ký"
        >
          <option value="auto">Tự động (CF → Groq → Gemini)</option>
          <option value="cloudflare">Cloudflare AI</option>
          <option value="groq">Groq</option>
          <option value="gemini">Gemini</option>
        </select>
      </div>

      {entry.isLocked && (
        <div className="journal-ai-privacy-hint">
          <ShieldAlert size={12} />
          <span>
            Bài này đang bật khóa E2EE. Chỉ bấm nút AI khi bạn đồng ý gửi nội
            dung trang này tới Gemini/Groq để phân tích.
          </span>
        </div>
      )}

      <div className="journal-ai-actions">
        <button
          type="button"
          className="ai-action-chip"
          disabled={loading}
          onClick={() => void runReflection('summary')}
        >
          <BookOpenCheck size={12} /> Tóm tắt &amp; Rút bài học
        </button>
        <button
          type="button"
          className="ai-action-chip"
          disabled={loading}
          onClick={() => void runReflection('empathy')}
        >
          <HeartHandshake size={12} /> Phản hồi cảm xúc
        </button>
        <button
          type="button"
          className="ai-action-chip"
          disabled={loading}
          onClick={() => void runReflection('highlights')}
        >
          <Lightbulb size={12} /> Gợi ý 3 điểm sáng
        </button>
        {loading && (
          <button
            type="button"
            className="ai-action-chip danger"
            onClick={stopStream}
          >
            <Square size={11} /> Dừng
          </button>
        )}
      </div>

      {fallbackNote && (
        <div className="ai-fallback-banner">{fallbackNote}</div>
      )}

      {error && (
        <div className="ai-error-banner">
          <span>{error}</span>
          {errorNeedsSettings && onOpenSettings && (
            <button
              type="button"
              className="cal-btn"
              onClick={onOpenSettings}
            >
              <Settings size={12} /> Mở Cài đặt AI
            </button>
          )}
        </div>
      )}

      {(output || loading) && (
        <div className="ai-output-card">
          {output ? (
            <AiSafeText text={output} />
          ) : (
            <div className="ai-thinking-dots">Đang đọc và suy ngẫm nhật ký...</div>
          )}

          {!loading && output && (
            <div className="ai-output-footer">
              <button
                type="button"
                className="ai-mini-btn"
                onClick={() => void handleCopy()}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                {copied ? 'Đã sao chép' : 'Sao chép'}
              </button>
              {mode === 'highlights' && (
                <button
                  type="button"
                  className="ai-mini-btn primary"
                  onClick={() => {
                    onAppendHighlights(output.trim());
                    setInsertedMsg('Đã chèn vào mục 3 điều tốt đẹp!');
                  }}
                >
                  <PlusCircle size={12} /> Chèn vào Điểm sáng
                </button>
              )}
              <button
                type="button"
                className="ai-mini-btn"
                onClick={() => {
                  onAppendContent(`\n\n--- Phản hồi AI (${entry.date}) ---\n${output.trim()}`);
                  setInsertedMsg('Đã chèn xuống cuối nhật ký!');
                }}
              >
                <PlusCircle size={12} /> Chèn cuối nhật ký
              </button>
              <button
                type="button"
                className="ai-mini-link-btn"
                onClick={() => {
                  setOutput('');
                  setMode(null);
                  setInsertedMsg(null);
                }}
              >
                <X size={12} /> Đóng
              </button>
              {insertedMsg && (
                <span className="ai-applied-tag">{insertedMsg}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

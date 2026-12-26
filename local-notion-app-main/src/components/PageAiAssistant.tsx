// src/components/PageAiAssistant.tsx
// Trợ lý AI cho mục Tài liệu / Editor: tạo tóm tắt, gợi ý tags, lập dàn ý / viết tiếp, cải thiện câu chữ.

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Square,
  Copy,
  Check,
  Wand2,
  Tags,
  FileText,
  AlignLeft,
  Settings,
  X,
} from 'lucide-react';
import {
  AI_PROVIDER_LABELS,
  AiServiceError,
  runAiTask,
  type AiProvider,
  type AiRouteChoice,
} from '../services/aiService';
import { AiSafeText } from './AiSafeText';

type PageAiMode = 'summary' | 'tags' | 'outline' | 'polish';

interface PageAiAssistantProps {
  pageId: number;
  pageTitle: string;
  pageSummary: string;
  pageTags: string[];
  pageContentText?: string;
  onApplySummary: (summary: string) => void;
  onAddTags: (tags: string[]) => void;
  onOpenSettings: () => void;
}

function parseSuggestedTags(raw: string): string[] {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^[-*•\d.)\s]+/gm, ',')
    .replace(/\n+/g, ',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of cleaned.split(/[,;#]+/)) {
    const tag = part.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!tag || tag.length > 32) continue;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
    if (result.length >= 6) break;
  }
  return result;
}

export function PageAiAssistant({
  pageId,
  pageTitle,
  pageSummary,
  pageTags,
  pageContentText,
  onApplySummary,
  onAddTags,
  onOpenSettings,
}: PageAiAssistantProps) {
  const [open, setOpen] = useState(false);
  const [draftInput, setDraftInput] = useState('');
  const [providerChoice, setProviderChoice] = useState<AiRouteChoice>('auto');
  const [mode, setMode] = useState<PageAiMode | null>(null);
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorNeedsSettings, setErrorNeedsSettings] = useState(false);
  const [activeMeta, setActiveMeta] = useState<{
    provider: AiProvider;
    model: string;
    usedFallback: boolean;
  } | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Hủy stream và reset kết quả khi đổi sang trang khác
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setOutput('');
    setError(null);
    setFallbackNote(null);
    setActiveMeta(null);
    setAppliedMsg(null);
    setMode(null);
  }, [pageId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const runAction = async (nextMode: PageAiMode) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setMode(nextMode);
    setLoading(true);
    setOutput('');
    setError(null);
    setErrorNeedsSettings(false);
    setFallbackNote(null);
    setAppliedMsg(null);

    const excerpt = (pageContentText || '').trim().slice(0, 3500);
    const sourceBlock = [
      `Tiêu đề trang: ${pageTitle || '(Chưa đặt tiêu đề)'}`,
      pageSummary ? `Tóm tắt hiện tại: ${pageSummary}` : '',
      pageTags.length > 0 ? `Tags hiện tại: ${pageTags.join(', ')}` : '',
      draftInput.trim()
        ? `Yêu cầu / đoạn văn bổ sung:\n${draftInput.trim()}`
        : '',
      excerpt ? `Nội dung hiện tại trong tài liệu:\n${excerpt}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    let prompt = '';
    if (nextMode === 'summary') {
      prompt = `${sourceBlock}\n\nHãy viết một câu tóm tắt ngắn gọn (tối đa 25-35 từ, bằng tiếng Việt, không kèm lời dẫn, không bọc ngoặc kép) để lưu vào phần mô tả của trang này.`;
    } else if (nextMode === 'tags') {
      prompt = `${sourceBlock}\n\nHãy gợi ý 4 đến 6 từ khóa (tags) ngắn gọn bằng tiếng Việt phù hợp để phân loại trang này. Chỉ trả về danh sách tags ngăn cách bằng dấu phẩy, không giải thích thêm.`;
    } else if (nextMode === 'outline') {
      prompt = `${sourceBlock}\n\nHãy lập dàn ý chi tiết hoặc viết tiếp nội dung mạch lạc bằng tiếng Việt cho tài liệu này (dùng gạch đầu dòng rõ ràng, sẵn sàng chèn vào trình soạn thảo).`;
    } else {
      prompt = `${sourceBlock}\n\nHãy biên tập và cải thiện câu chữ cho đoạn nội dung trên (hoặc đề xuất đoạn mở đầu chuyên nghiệp nếu chưa có nội dung) bằng tiếng Việt rõ ràng, súc tích và tự nhiên.`;
    }

    try {
      const res = await runAiTask({
        task: nextMode === 'summary' || nextMode === 'tags' ? 'quick_summary' : 'page_assist',
        preferredProvider: providerChoice,
        systemInstruction:
          'Bạn là trợ lý viết và tổ chức kiến thức trong ứng dụng ghi chú cá nhân. Trả lời bằng tiếng Việt tự nhiên, súc tích, đúng trọng tâm.',
        messages: [{ role: 'user', content: prompt }],
        maxOutputTokens: nextMode === 'summary' || nextMode === 'tags' ? 220 : 1200,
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
      const msg =
        err instanceof Error ? err.message : 'Không thể gọi trợ lý AI.';
      setError(msg);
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
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplySummary = () => {
    const clean = output
      .replace(/^["'«»]+|["'«»]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return;
    onApplySummary(clean);
    setAppliedMsg('Đã cập nhật vào dòng Tóm tắt trang!');
  };

  const handleApplyTags = () => {
    const parsed = parseSuggestedTags(output);
    if (parsed.length === 0) return;
    onAddTags(parsed);
    setAppliedMsg(`Đã thêm ${parsed.length} tag vào trang!`);
  };

  return (
    <div className="page-ai-wrap">
      <button
        type="button"
        className={`page-ai-toggle-btn ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Mở Trợ lý AI (Gemini / Groq) cho trang tài liệu này"
      >
        <Sparkles size={12} /> Trợ lý AI
      </button>

      {open && (
        <div className="page-ai-drawer">
          <div className="page-ai-head">
            <div className="page-ai-head-left">
              <Sparkles size={14} />
              <strong>Trợ lý AI Tài liệu</strong>
              {activeMeta && (
                <span className="ai-provider-badge">
                  {AI_PROVIDER_LABELS[activeMeta.provider]} · {activeMeta.model}
                  {activeMeta.usedFallback ? ' (dự phòng)' : ''}
                </span>
              )}
            </div>
            <div className="page-ai-head-right">
              <select
                className="task-mini-select"
                value={providerChoice}
                onChange={(e) =>
                  setProviderChoice(e.target.value as AiRouteChoice)
                }
                aria-label="Chọn nhà cung cấp AI cho tài liệu"
              >
                <option value="auto">Tự động (Groq → CF → Gemini)</option>
                <option value="groq">Groq</option>
                <option value="cloudflare">Cloudflare AI</option>
                <option value="gemini">Gemini</option>
              </select>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setOpen(false)}
                aria-label="Đóng Trợ lý AI tài liệu"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <textarea
            className="page-ai-input"
            lang="vi"
            rows={2}
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            placeholder="Nhập yêu cầu thêm hoặc dán đoạn cần viết lại — để trống để AI tự đọc nội dung tài liệu hiện tại..."
          />

          <div className="page-ai-actions">
            <button
              type="button"
              className="ai-action-chip"
              disabled={loading}
              onClick={() => void runAction('summary')}
            >
              <AlignLeft size={12} /> Tạo tóm tắt
            </button>
            <button
              type="button"
              className="ai-action-chip"
              disabled={loading}
              onClick={() => void runAction('tags')}
            >
              <Tags size={12} /> Gợi ý Tags
            </button>
            <button
              type="button"
              className="ai-action-chip"
              disabled={loading}
              onClick={() => void runAction('outline')}
            >
              <FileText size={12} /> Lập dàn ý / Viết tiếp
            </button>
            <button
              type="button"
              className="ai-action-chip"
              disabled={loading}
              onClick={() => void runAction('polish')}
            >
              <Wand2 size={12} /> Cải thiện câu chữ
            </button>
            {loading && (
              <button
                type="button"
                className="ai-action-chip danger"
                onClick={stopGeneration}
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
              {errorNeedsSettings && (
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
                <div className="ai-thinking-dots">Đang tạo nội dung...</div>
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
                  {mode === 'summary' && (
                    <button
                      type="button"
                      className="ai-mini-btn primary"
                      onClick={handleApplySummary}
                    >
                      Áp dụng vào Tóm tắt
                    </button>
                  )}
                  {mode === 'tags' && (
                    <button
                      type="button"
                      className="ai-mini-btn primary"
                      onClick={handleApplyTags}
                    >
                      + Thêm các Tag gợi ý
                    </button>
                  )}
                  {appliedMsg && (
                    <span className="ai-applied-tag">{appliedMsg}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

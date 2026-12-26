import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Handshake,
  PieChart,
  Send,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type {
  FinanceCategory,
  FinanceDebt,
  FinanceRecurring,
  FinanceTransaction,
  FinanceWallet,
} from '../../db';
import {
  AI_PROVIDER_LABELS,
  AiServiceError,
  runAiTask,
  type AiProvider,
  type AiRouteChoice,
} from '../../services/aiService';
import { AiSafeText } from '../AiSafeText';
import {
  computeDebtTotals,
  formatMonthLabel,
  formatVnd,
  normalizeDebtAmounts,
  sanitizeVnd,
  type FinanceMonthMetrics,
} from '../../utils/financeUtils';

type FinanceAiMode = 'audit' | 'budget' | 'debt' | 'custom';

interface FinanceAiPanelProps {
  monthKey: string;
  metrics: FinanceMonthMetrics;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  walletsWithBalance: Array<FinanceWallet & { balance: number }>;
  upcomingRecurrings: FinanceRecurring[];
  debts: FinanceDebt[];
  hideAmounts: boolean;
  onOpenSettings?: () => void;
}

export function buildFinanceContextSummary(params: {
  monthKey: string;
  metrics: FinanceMonthMetrics;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  walletsWithBalance: Array<FinanceWallet & { balance: number }>;
  upcomingRecurrings: FinanceRecurring[];
  debts: FinanceDebt[];
}): string {
  const {
    monthKey,
    metrics,
    monthTxs,
    categories,
    walletsWithBalance,
    upcomingRecurrings,
    debts,
  } = params;

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const activeExpenses = monthTxs.filter(
    (tx) => !tx.deletedAt && tx.type === 'expense'
  );

  // Top danh mục chi trong tháng
  const catTotals = new Map<string, number>();
  for (const tx of activeExpenses) {
    catTotals.set(
      tx.categoryId,
      (catTotals.get(tx.categoryId) ?? 0) + sanitizeVnd(tx.amount)
    );
  }
  const topCats = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id, amt]) => `- ${catMap.get(id)?.name || 'Khác'}: ${formatVnd(amt)}`)
    .join('\n');

  const recentLines = monthTxs
    .filter((tx) => !tx.deletedAt)
    .sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt - a.updatedAt
    )
    .slice(0, 12)
    .map((tx) => {
      const sign = tx.type === 'income' ? '+' : tx.type === 'transfer' ? '⇄' : '-';
      const catName =
        tx.type === 'transfer'
          ? 'Chuyển ví'
          : catMap.get(tx.categoryId)?.name || 'Khác';
      return `- ${tx.date}: ${sign}${formatVnd(tx.amount)} | ${catName} | ${tx.note}`;
    })
    .join('\n');

  const walletLines = walletsWithBalance
    .map((w) => `- ${w.name}: ${formatVnd(w.balance)}`)
    .join('\n');

  const recLines = upcomingRecurrings
    .slice(0, 8)
    .map((r) => `- ${r.title}: ${formatVnd(r.amount)} (ngày ${r.dayOfMonth})`)
    .join('\n');

  const activeOpenDebts = debts.filter((d) => !d.deletedAt && d.status === 'open');
  const debtTotals = computeDebtTotals(debts);
  const debtLines = activeOpenDebts
    .slice(0, 8)
    .map((d) => {
      const { amount, remaining } = normalizeDebtAmounts(d.amount, d.paidAmount);
      const label = d.type === 'payable' ? 'Mình nợ' : 'Người khác nợ';
      return `- ${label} ${d.person}: còn ${formatVnd(remaining)} / ${formatVnd(amount)}${
        d.dueDate ? ` (hạn ${d.dueDate})` : ''
      }`;
    })
    .join('\n');

  return [
    `Kỳ tài chính: ${formatMonthLabel(monthKey)} (Ngày ${metrics.currentDayInCycle}/${metrics.daysTotal}, còn ${metrics.daysRemaining} ngày)`,
    `Tổng thu: ${formatVnd(metrics.totalIncome)} | Tổng chi: ${formatVnd(metrics.totalExpense)} | Dòng tiền ròng: ${formatVnd(metrics.netFlow, { signed: true })}`,
    `Hôm nay còn tiêu an toàn: ${formatVnd(metrics.safeToSpendToday)} | Pace Bar: ${metrics.paceSpendPct}% chi so với ${metrics.paceTimePct}% thời gian (${metrics.paceLabel})`,
    `3 giỏ Flex Budgeting:\n- Cố định: ${formatVnd(metrics.fixedSpent)} / ${formatVnd(metrics.fixedLimit)}\n- Tích lũy: ${formatVnd(metrics.sinkingSpent)} / ${formatVnd(metrics.sinkingLimit)}\n- Linh hoạt: ${formatVnd(metrics.flexSpent)} / ${formatVnd(metrics.flexLimit)} (còn ${formatVnd(metrics.flexRemaining)})`,
    walletLines ? `Số dư các ví hiện tại:\n${walletLines}` : '',
    topCats ? `Top danh mục chi nhiều nhất tháng:\n${topCats}` : '',
    recLines ? `Khoản cố định sắp đến hạn chưa trả (${formatVnd(metrics.upcomingFixedTotal)}):\n${recLines}` : '',
    `Công nợ đang mở: Mình đang nợ ${formatVnd(debtTotals.payableTotal)} | Người khác đang nợ ${formatVnd(debtTotals.receivableTotal)}`,
    debtLines ? `Chi tiết công nợ đang mở:\n${debtLines}` : '',
    recentLines ? `Giao dịch gần đây:\n${recentLines}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function FinanceAiPanel({
  monthKey,
  metrics,
  monthTxs,
  categories,
  walletsWithBalance,
  upcomingRecurrings,
  debts,
  hideAmounts,
  onOpenSettings,
}: FinanceAiPanelProps) {
  const [open, setOpen] = useState(false);
  const [questionDraft, setQuestionDraft] = useState('');
  const [providerChoice, setProviderChoice] = useState<AiRouteChoice>('auto');
  const [mode, setMode] = useState<FinanceAiMode | null>(null);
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

  const abortRef = useRef<AbortController | null>(null);
  const isComposingRef = useRef(false);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setOutput('');
    setError(null);
    setFallbackNote(null);
    setActiveMeta(null);
    setMode(null);
  }, [monthKey]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const contextSummary = useMemo(
    () =>
      buildFinanceContextSummary({
        monthKey,
        metrics,
        monthTxs,
        categories,
        walletsWithBalance,
        upcomingRecurrings,
        debts,
      }),
    [
      monthKey,
      metrics,
      monthTxs,
      categories,
      walletsWithBalance,
      upcomingRecurrings,
      debts,
    ]
  );

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const runFinanceAi = async (nextMode: FinanceAiMode) => {
    if (nextMode === 'custom' && !questionDraft.trim()) {
      setError('Hãy nhập câu hỏi về ví hoặc kế hoạch chi tiêu trước khi gửi nhé.');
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

    let prompt = '';
    if (nextMode === 'audit') {
      prompt = `${contextSummary}\n\nHãy đóng vai cố vấn tài chính cá nhân thực tế:\n1. Đánh giá nhanh tình hình thu chi & tốc độ Pace Bar hiện tại (2–3 câu).\n2. Chỉ ra 2–3 hạng mục đang chiếm tỷ trọng lớn hoặc dễ rò rỉ tiền.\n3. Đề xuất 3 hành động cụ thể trong ${metrics.daysRemaining} ngày còn lại để giữ vững quỹ linh hoạt.`;
    } else if (nextMode === 'budget') {
      prompt = `${contextSummary}\n\nHãy phân tích phân bổ 3 giỏ Flex Budgeting (Cố định / Tích lũy / Linh hoạt) và mức tiêu an toàn hôm nay (${formatVnd(
        metrics.safeToSpendToday
      )}). Đưa ra gợi ý điều chỉnh hạn mức hợp lý cho tháng này/tháng sau kèm tỷ lệ % cụ thể và lưu ý về số dư các ví.`;
    } else if (nextMode === 'debt') {
      prompt = `${contextSummary}\n\nHãy phân tích tình hình Công nợ (Vay / Mượn) kết hợp với số dư hiện có trong các ví và các khoản cố định sắp đến hạn:\n1. Đánh giá áp lực công nợ hiện tại.\n2. Đề xuất thứ tự ưu tiên trả nợ / nhắc thu nợ an toàn mà không làm hụt tiền sinh hoạt.\n3. Gợi ý 1 nguyên tắc nhỏ để quản lý vay mượn gọn gàng hơn.`;
    } else {
      prompt = `${contextSummary}\n\nCâu hỏi của người dùng:\n${questionDraft.trim()}\n\nHãy trả lời trực tiếp, rõ ràng, có dẫn chứng bằng đúng số liệu VND ở trên.`;
    }

    try {
      const res = await runAiTask({
        task: 'page_assist',
        preferredProvider: providerChoice,
        systemInstruction:
          'Bạn là trợ lý quản lý tài chính cá nhân sắc sảo, thực tế và thân thiện trong ứng dụng Local Notion. Trả lời bằng tiếng Việt rõ ràng, súc tích, dùng đúng số liệu VND người dùng có, không bịa đặt giao dịch.',
        messages: [{ role: 'user', content: prompt }],
        maxOutputTokens: 1100,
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
      if (nextMode === 'custom') {
        setQuestionDraft('');
      }
    } catch (err) {
      if (err instanceof AiServiceError && err.code === 'ABORTED') {
        return;
      }
      console.error('[FinanceAiPanel] Lỗi gọi AI tài chính:', err);
      const msg =
        err instanceof Error ? err.message : 'Không thể kết nối Trợ lý AI.';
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

  return (
    <div className="fin-ai-wrap">
      <button
        type="button"
        className={`fin-ai-toggle-btn ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Mở Trợ lý AI phân tích Ví, Ngân sách & Công nợ"
      >
        <Sparkles size={13} />
        <span>Trợ lý AI Ví</span>
      </button>

      {open && (
        <div className="fin-ai-drawer">
          <div className="page-ai-head">
            <div className="page-ai-head-left">
              <Sparkles size={14} />
              <strong>Trợ lý AI Tài chính ({formatMonthLabel(monthKey)})</strong>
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
                aria-label="Chọn nhà cung cấp AI cho mục Tài chính"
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
                aria-label="Đóng Trợ lý AI Tài chính"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {hideAmounts && (
            <div className="fin-ai-privacy-note">
              <ShieldAlert size={13} />
              <span>
                Đang bật chế độ ẩn số tiền trên màn hình — khi bấm phân tích, số liệu tóm tắt của tháng vẫn được gửi cho AI bạn chọn.
              </span>
            </div>
          )}

          <div className="page-ai-actions">
            <button
              type="button"
              className={`ai-action-chip ${mode === 'audit' && loading ? 'active' : ''}`}
              disabled={loading}
              onClick={() => void runFinanceAi('audit')}
            >
              <PieChart size={12} /> Phân tích chi tiêu &amp; Pace
            </button>
            <button
              type="button"
              className={`ai-action-chip ${mode === 'budget' && loading ? 'active' : ''}`}
              disabled={loading}
              onClick={() => void runFinanceAi('budget')}
            >
              <SlidersHorizontal size={12} /> Tối ưu 3 giỏ ngân sách
            </button>
            <button
              type="button"
              className={`ai-action-chip ${mode === 'debt' && loading ? 'active' : ''}`}
              disabled={loading}
              onClick={() => void runFinanceAi('debt')}
            >
              <Handshake size={12} /> Kế hoạch Công nợ &amp; Ví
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

          <form
            className="fin-ai-ask-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (isComposingRef.current) return;
              void runFinanceAi('custom');
            }}
          >
            <input
              type="text"
              className="fin-ai-ask-input"
              lang="vi"
              value={questionDraft}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                isComposingRef.current = false;
                setQuestionDraft(e.currentTarget.value);
              }}
              onChange={(e) => setQuestionDraft(e.target.value)}
              placeholder='Hỏi AI về ví của bạn... vd: "Mua thêm sách 300k có vượt ngân sách không?"'
              disabled={loading}
            />
            <button
              type="submit"
              className="fin-btn-primary fin-ai-send-btn"
              disabled={loading || !questionDraft.trim()}
            >
              <Send size={13} /> Hỏi AI
            </button>
          </form>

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
                <div className="ai-thinking-dots">
                  Đang phân tích dữ liệu ví &amp; ngân sách...
                </div>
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
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

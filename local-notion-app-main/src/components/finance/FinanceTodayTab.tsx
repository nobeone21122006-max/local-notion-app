import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  FinanceCategory,
  FinanceTransaction,
  FinanceWallet,
} from '../../db';
import {
  BUCKET_META,
  formatRelativeDateVi,
  formatVnd,
  parseQuickFinanceInput,
  type FinanceMonthMetrics,
  type ParsedQuickTx,
} from '../../utils/financeUtils';

interface FinanceTodayTabProps {
  metrics: FinanceMonthMetrics;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  wallets: FinanceWallet[];
  hideAmounts: boolean;
  isMobile: boolean;
  onToggleHideAmounts: () => void;
  onQuickAdd: (parsed: ParsedQuickTx) => Promise<void>;
  onOpenNewModal: () => void;
  onEditTx: (tx: FinanceTransaction) => void;
  onDeleteTx: (tx: FinanceTransaction) => Promise<void>;
  onGoToPlan: () => void;
  onGoToLedger: () => void;
}

export function FinanceTodayTab({
  metrics,
  monthTxs,
  categories,
  wallets,
  hideAmounts,
  isMobile,
  onToggleHideAmounts,
  onQuickAdd,
  onOpenNewModal,
  onEditTx,
  onDeleteTx,
  onGoToPlan,
  onGoToLedger,
}: FinanceTodayTabProps) {
  const [quickDraft, setQuickDraft] = useState('');
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('all');
  const isComposingRef = useRef(false);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const walletMap = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  const parsedPreview = useMemo(
    () => parseQuickFinanceInput(quickDraft, categories, wallets),
    [quickDraft, categories, wallets]
  );

  const activeExpenseCats = useMemo(
    () =>
      categories
        .filter((c) => !c.deletedAt && c.type === 'expense')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const recentTxs = useMemo(() => {
    return monthTxs
      .filter((tx) => {
        if (tx.deletedAt) return false;
        if (selectedCatFilter !== 'all' && tx.categoryId !== selectedCatFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) =>
        b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt - a.updatedAt
      )
      .slice(0, isMobile ? 12 : 8);
  }, [monthTxs, selectedCatFilter, isMobile]);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposingRef.current) return;
    setQuickError(null);

    if (!parsedPreview) {
      setQuickError(
        'Chưa nhận diện được số tiền. Hãy nhập kiểu: "cà phê 35k #clb ví bank" hoặc "2.5tr tiền trọ".'
      );
      return;
    }

    setQuickSubmitting(true);
    try {
      await onQuickAdd(parsedPreview);
      setQuickDraft('');
    } catch (err) {
      console.error('[FinanceTodayTab] Lỗi thêm nhanh:', err);
      setQuickError(
        err instanceof Error
          ? `Không thể lưu giao dịch: ${err.message}`
          : 'Không thể lưu giao dịch.'
      );
    } finally {
      setQuickSubmitting(false);
    }
  };

  const bucketCards = [
    {
      key: 'fixed' as const,
      spent: metrics.fixedSpent,
      limit: metrics.fixedLimit,
    },
    {
      key: 'sinking' as const,
      spent: metrics.sinkingSpent,
      limit: metrics.sinkingLimit,
    },
    {
      key: 'flex' as const,
      spent: metrics.flexSpent,
      limit: metrics.flexLimit,
    },
  ];

  return (
    <div className="fin-today-stack">
      {/* Row 1: 2 Hero Cards — Safe-to-Spend & Pace Bar */}
      <div className="fin-hero-grid">
        <div className="fin-card fin-hero-card">
          <div className="fin-card-top-row">
            <span className="fin-card-eyebrow">
              {isMobile ? 'Chi tiêu an toàn hôm nay:' : 'Hôm nay còn tiêu an toàn:'}
            </span>
            <button
              type="button"
              className="icon-btn fin-eye-btn"
              onClick={onToggleHideAmounts}
              title={hideAmounts ? 'Hiện số tiền' : 'Ẩn số tiền (Riêng tư)'}
              aria-label={hideAmounts ? 'Hiện số tiền' : 'Ẩn số tiền'}
            >
              {hideAmounts ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <div
            className={`fin-hero-amount ${
              metrics.safeToSpendToday < 0 ? 'is-danger' : ''
            }`}
          >
            {formatVnd(metrics.safeToSpendToday, { hide: hideAmounts })}
          </div>

          <div className="fin-hero-sub">
            Chu kỳ còn <strong>{metrics.daysRemaining}</strong> ngày
            {metrics.upcomingFixedTotal > 0 && (
              <>
                {' '}
                · Đã giữ{' '}
                <strong>
                  {formatVnd(metrics.upcomingFixedTotal, { hide: hideAmounts })}
                </strong>{' '}
                cố định sắp hạn
              </>
            )}
          </div>
        </div>

        <div className="fin-card fin-pace-card">
          <div className="fin-card-top-row">
            <span className="fin-card-eyebrow">
              Tốc độ chi tiêu linh hoạt (Pace: Ngày {metrics.currentDayInCycle}/
              {metrics.daysTotal})
            </span>
            <span className={`fin-pace-pct fin-pace--${metrics.paceStatus}`}>
              {metrics.paceSpendPct}%
            </span>
          </div>

          <div className="fin-pace-track" aria-label="Thanh tốc độ chi tiêu">
            <div
              className={`fin-pace-fill fin-pace--${metrics.paceStatus}`}
              style={{ width: `${Math.min(100, metrics.paceSpendPct)}%` }}
            />
            <div
              className="fin-pace-marker"
              style={{ left: `${metrics.paceTimePct}%` }}
              title={`Mốc thời gian chu kỳ: Ngày ${metrics.currentDayInCycle}/${metrics.daysTotal} (${metrics.paceTimePct}%)`}
            />
          </div>

          <div className={`fin-pace-status fin-pace--${metrics.paceStatus}`}>
            {metrics.paceLabel}
          </div>
        </div>
      </div>

      {/* Row 2: 3 Summary KPIs */}
      {!isMobile && (
        <div className="fin-kpi-3-grid">
          <div className="fin-card fin-kpi-mini">
            <span className="fin-kpi-label">
              <TrendingUp size={13} className="fin-text-income" /> Tổng thu
            </span>
            <strong className="fin-kpi-val fin-text-income">
              {formatVnd(metrics.totalIncome, { signed: true, hide: hideAmounts })}
            </strong>
          </div>

          <div className="fin-card fin-kpi-mini">
            <span className="fin-kpi-label">
              <TrendingDown size={13} className="fin-text-expense" /> Đã chi
            </span>
            <strong className="fin-kpi-val fin-text-expense">
              {metrics.totalExpense > 0
                ? formatVnd(-metrics.totalExpense, { hide: hideAmounts })
                : formatVnd(0, { hide: hideAmounts })}
            </strong>
          </div>

          <div className="fin-card fin-kpi-mini">
            <span className="fin-kpi-label">
              <Wallet size={13} /> Quỹ linh hoạt
            </span>
            <strong
              className={`fin-kpi-val ${
                metrics.flexRemaining < 0 ? 'fin-text-expense' : ''
              }`}
            >
              {formatVnd(metrics.flexRemaining, { hide: hideAmounts })}
            </strong>
          </div>
        </div>
      )}

      {/* Row 3: Quick-Add Natural Input (Regex local, IME-safe) */}
      <form className="fin-card fin-quick-box" onSubmit={(e) => void handleQuickSubmit(e)}>
        <div className="fin-quick-row">
          <input
            type="text"
            className="fin-quick-input"
            lang="vi"
            value={quickDraft}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              setQuickDraft(e.currentTarget.value);
            }}
            onChange={(e) => {
              setQuickDraft(e.target.value);
              setQuickError(null);
            }}
            placeholder='cà phê 35k #clb ví bank'
            disabled={quickSubmitting}
          />
          <button
            type="submit"
            className="fin-btn-primary fin-quick-submit"
            disabled={quickSubmitting}
          >
            {isMobile ? 'Thêm' : 'Thêm nhanh (Enter)'}
          </button>
          {!isMobile && (
            <button
              type="button"
              className="fin-btn-ghost"
              onClick={onOpenNewModal}
              title="Mở biểu mẫu đầy đủ (hoặc Chuyển ví)"
            >
              <Plus size={14} /> Chi tiết
            </button>
          )}
        </div>

        {parsedPreview ? (
          <div className="fin-quick-preview">
            <span
              className={`fin-preview-badge ${
                parsedPreview.type === 'income' ? 'income' : 'expense'
              }`}
            >
              {parsedPreview.type === 'income' ? 'Thu' : 'Chi'} ·{' '}
              {formatVnd(parsedPreview.amount, {
                signed: parsedPreview.type === 'income',
              })}
            </span>
            <span className="fin-preview-chip">
              {parsedPreview.categoryIcon} {parsedPreview.categoryName}
            </span>
            <span className="fin-preview-chip">
              {parsedPreview.walletName}
            </span>
            {parsedPreview.tags.map((t) => (
              <span key={t} className="fin-tag-pill">
                #{t}
              </span>
            ))}
          </div>
        ) : (
          <div className="fin-quick-hint">
            Gõ: <code>35k cà phê #clb ví bank</code>, <code>1.5tr tiền trọ</code> hoặc{' '}
            <code>+2tr lương làm thêm</code>
          </div>
        )}

        {quickError && <div className="fin-error-inline">{quickError}</div>}
      </form>

      {/* Mobile horizontal category filter chips (theo mockup iPhone) */}
      {isMobile && (
        <div className="fin-mobile-cat-chips">
          <button
            type="button"
            className={`fin-cat-chip ${selectedCatFilter === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedCatFilter('all')}
          >
            Tất cả
          </button>
          {activeExpenseCats.slice(0, 7).map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`fin-cat-chip ${selectedCatFilter === cat.id ? 'active' : ''}`}
              onClick={() => setSelectedCatFilter(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Row 4: 3 Flex Buckets + Recent Transactions */}
      <div className="fin-lower-grid">
        {/* 3 giỏ Ngân sách */}
        <section className="fin-card fin-buckets-card">
          <div className="fin-section-head">
            <h3>3 giỏ Ngân sách (Flex Budgeting)</h3>
            <button
              type="button"
              className="fin-link-btn"
              onClick={onGoToPlan}
              title="Thiết lập hạn mức 3 giỏ"
            >
              <SlidersHorizontal size={12} /> Chỉnh hạn mức
            </button>
          </div>

          <div className="fin-buckets-list">
            {bucketCards.map(({ key, spent, limit }) => {
              const meta = BUCKET_META[key];
              const pct =
                limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0;
              const isOver = limit > 0 && spent > limit;
              return (
                <div key={key} className="fin-bucket-item">
                  <div className="fin-bucket-item-top">
                    <strong>{meta.label}</strong>
                    <span className={`fin-bucket-pct ${isOver ? 'is-danger' : ''}`}>
                      {limit > 0 ? `${pct}%` : 'Chưa đặt'}
                      {key === 'flex' && limit > 0
                        ? ` · ${
                            metrics.paceStatus === 'green'
                              ? 'Pace ok'
                              : metrics.paceStatus === 'yellow'
                              ? 'Hơi nhanh'
                              : 'Vượt tốc độ'
                          }`
                        : ''}
                    </span>
                  </div>
                  <div className="fin-bucket-nums">
                    <span>
                      {formatVnd(spent, { hide: hideAmounts })} /{' '}
                      {formatVnd(limit, { hide: hideAmounts })}
                    </span>
                  </div>
                  <div className="fin-bar-track">
                    <div
                      className="fin-bar-fill"
                      style={{
                        width: `${Math.min(100, Math.max(0, pct))}%`,
                        backgroundColor: isOver ? '#ef4444' : meta.color,
                      }}
                    />
                    {key === 'flex' && limit > 0 && (
                      <div
                        className="fin-pace-marker fin-pace-marker--sm"
                        style={{ left: `${metrics.paceTimePct}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Giao dịch gần đây */}
        <section className="fin-card fin-recent-card">
          <div className="fin-section-head">
            <h3>Giao dịch gần đây</h3>
            <button type="button" className="fin-link-btn" onClick={onGoToLedger}>
              Xem tất cả ({monthTxs.filter((t) => !t.deletedAt).length})
            </button>
          </div>

          {recentTxs.length === 0 ? (
            <div className="fin-empty-hint">
              Chưa có giao dịch nào trong tháng này. Hãy gõ vào ô nhập nhanh phía trên hoặc bấm <strong>+</strong>.
            </div>
          ) : (
            <div className="fin-tx-list">
              {recentTxs.map((tx) => {
                const cat = catMap.get(tx.categoryId);
                const fromWallet = walletMap.get(tx.walletId);
                const toWallet = tx.toWalletId ? walletMap.get(tx.toWalletId) : null;
                const bucketLabel =
                  tx.type === 'income'
                    ? 'Thu nhập'
                    : tx.type === 'transfer'
                    ? 'Chuyển ví'
                    : tx.bucket === 'fixed'
                    ? 'Cố định'
                    : tx.bucket === 'sinking'
                    ? 'Tích lũy'
                    : 'Linh hoạt';

                return (
                  <div key={tx.id} className="fin-tx-row">
                    <div className="fin-tx-icon">
                      {tx.type === 'transfer' ? (
                        <ArrowRightLeft size={15} />
                      ) : (
                        cat?.icon || '💸'
                      )}
                    </div>
                    <div className="fin-tx-main">
                      <div className="fin-tx-title">
                        {tx.type === 'transfer' && fromWallet && toWallet
                          ? `${fromWallet.name} → ${toWallet.name}`
                          : tx.note}
                      </div>
                      <div className="fin-tx-meta">
                        <span
                          className={`fin-tx-amount ${
                            tx.type === 'income'
                              ? 'fin-text-income'
                              : tx.type === 'transfer'
                              ? 'fin-text-transfer'
                              : 'fin-text-expense'
                          }`}
                        >
                          {tx.type === 'income'
                            ? formatVnd(tx.amount, { signed: true, hide: hideAmounts })
                            : tx.type === 'transfer'
                            ? formatVnd(tx.amount, { hide: hideAmounts })
                            : formatVnd(-tx.amount, { hide: hideAmounts })}
                        </span>
                        <span className="fin-meta-pill">{bucketLabel}</span>
                        {fromWallet && tx.type !== 'transfer' && (
                          <span className="fin-meta-muted">{fromWallet.name}</span>
                        )}
                        {(tx.tags || []).map((tag) => (
                          <span key={tag} className="fin-tag-pill">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="fin-tx-right">
                      <span className="fin-tx-date">
                        {formatRelativeDateVi(tx.date)}
                      </span>
                      <div className="fin-tx-actions">
                        <button
                          type="button"
                          className="action-btn"
                          onClick={() => onEditTx(tx)}
                          title="Sửa giao dịch"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="action-btn delete-btn"
                          onClick={() => void onDeleteTx(tx)}
                          title="Xóa giao dịch"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

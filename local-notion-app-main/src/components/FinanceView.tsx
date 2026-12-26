import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  PiggyBank,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import {
  db,
  getTodayKey,
  type FinanceBudget,
  type FinanceCategory,
  type FinanceDebt,
  type FinanceRecurring,
  type FinanceTransaction,
  type FinanceTxType,
  type FinanceWallet,
} from '../db';
import { useIsMobile } from '../hooks/useIsMobile';
import {
  buildDateInMonth,
  computeFinanceMonthMetrics,
  computeWalletBalances,
  DEFAULT_FINANCE_WALLETS,
  ensureDefaultFinanceData,
  FINANCE_CONFIG_BUDGET_ID,
  formatMonthLabel,
  formatVnd,
  generateFinanceId,
  getCurrentMonthKey,
  isRecurringPaidInMonth,
  normalizeDebtAmounts,
  sanitizeVnd,
  shiftMonthKey,
  type ParsedQuickTx,
} from '../utils/financeUtils';
import { FinanceTodayTab } from './finance/FinanceTodayTab';
import { FinancePlanTab } from './finance/FinancePlanTab';
import { FinanceLedgerTab } from './finance/FinanceLedgerTab';
import { FinanceStatsTab } from './finance/FinanceStatsTab';
import {
  buildFinanceContextSummary,
  FinanceAiPanel,
} from './finance/FinanceAiPanel';
import {
  FinanceTxModal,
  type FinanceTxFormPayload,
} from './finance/FinanceTxModal';

type FinanceSubTab = 'today' | 'plan' | 'ledger' | 'stats';

const HIDE_AMOUNTS_KEY = 'local_notion_finance_hide_amounts';

interface FinanceViewProps {
  onOpenAiSettings?: () => void;
  onAiContextChange?: (contextText: string) => void;
}

export function FinanceView({
  onOpenAiSettings,
  onAiContextChange,
}: FinanceViewProps) {
  const isMobile = useIsMobile();
  const [subTab, setSubTab] = useState<FinanceSubTab>('today');
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentMonthKey());
  const [hideAmounts, setHideAmounts] = useState<boolean>(
    () => localStorage.getItem(HIDE_AMOUNTS_KEY) === '1'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [undoTx, setUndoTx] = useState<FinanceTransaction | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [modalDefaultType, setModalDefaultType] = useState<FinanceTxType>('expense');

  // Seed danh mục & ví mặc định idempotent (chống trùng dưới StrictMode, không nuốt lỗi)
  useEffect(() => {
    let active = true;
    ensureDefaultFinanceData().catch((err) => {
      console.error('[FinanceView] Lỗi khởi tạo dữ liệu mặc định:', err);
      if (active) {
        setErrorMsg(
          err instanceof Error
            ? `Không thể khởi tạo dữ liệu Tài chính: ${err.message}`
            : 'Không thể khởi tạo dữ liệu Tài chính.'
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const allTxs = useLiveQuery(() => db.financeTransactions.toArray()) ?? [];
  const categories = useLiveQuery(() => db.financeCategories.toArray()) ?? [];
  const budgets = useLiveQuery(() => db.financeBudgets.toArray()) ?? [];
  const recurrings = useLiveQuery(() => db.financeRecurring.toArray()) ?? [];
  const debts = useLiveQuery(() => db.financeDebts.toArray()) ?? [];

  const configBudget = useMemo(
    () => budgets.find((b) => b.id === FINANCE_CONFIG_BUDGET_ID),
    [budgets]
  );

  const wallets = useMemo<FinanceWallet[]>(() => {
    if (Array.isArray(configBudget?.wallets) && configBudget.wallets.length > 0) {
      return configBudget.wallets;
    }
    return DEFAULT_FINANCE_WALLETS;
  }, [configBudget]);

  const monthBudget = useMemo(
    () => budgets.find((b) => b.id === monthKey && !b.deletedAt) ?? null,
    [budgets, monthKey]
  );

  const prevMonthKey = useMemo(() => shiftMonthKey(monthKey, -1), [monthKey]);
  const prevMonthBudget = useMemo(
    () => budgets.find((b) => b.id === prevMonthKey && !b.deletedAt) ?? null,
    [budgets, prevMonthKey]
  );

  const monthTxs = useMemo(
    () =>
      allTxs.filter(
        (tx) => !tx.deletedAt && (tx.monthKey || tx.date.slice(0, 7)) === monthKey
      ),
    [allTxs, monthKey]
  );

  const metrics = useMemo(
    () =>
      computeFinanceMonthMetrics({
        monthKey,
        monthTxs,
        budget: monthBudget,
        recurrings,
      }),
    [monthKey, monthTxs, monthBudget, recurrings]
  );

  const walletsWithBalance = useMemo(
    () => computeWalletBalances(wallets, allTxs, debts),
    [wallets, allTxs, debts]
  );

  const upcomingRecurrings = useMemo(
    () =>
      recurrings
        .filter(
          (r) =>
            !r.deletedAt &&
            r.active &&
            !isRecurringPaidInMonth(r, monthKey, monthTxs)
        )
        .sort((a, b) => a.dayOfMonth - b.dayOfMonth),
    [recurrings, monthKey, monthTxs]
  );

  // Đồng bộ ngữ cảnh tài chính sang AiChatDrawer toàn cục khi người dùng đang mở mục Tài chính
  useEffect(() => {
    if (!onAiContextChange) return;
    const summary = buildFinanceContextSummary({
      monthKey,
      metrics,
      monthTxs,
      categories,
      walletsWithBalance,
      upcomingRecurrings,
      debts,
    });
    onAiContextChange(summary);
    return () => {
      onAiContextChange('');
    };
  }, [
    onAiContextChange,
    monthKey,
    metrics,
    monthTxs,
    categories,
    walletsWithBalance,
    upcomingRecurrings,
    debts,
  ]);

  const toggleHideAmounts = useCallback(() => {
    setHideAmounts((prev) => {
      const next = !prev;
      localStorage.setItem(HIDE_AMOUNTS_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  const handleQuickAdd = useCallback(
    async (parsed: ParsedQuickTx) => {
      setErrorMsg(null);
      const today = getTodayKey();
      const targetDate =
        today.startsWith(monthKey) ? today : buildDateInMonth(monthKey, 1);
      const record: FinanceTransaction = {
        id: generateFinanceId('tx'),
        date: targetDate,
        monthKey,
        type: parsed.type,
        amount: sanitizeVnd(parsed.amount),
        bucket: parsed.bucket,
        categoryId: parsed.categoryId,
        walletId: parsed.walletId,
        note: parsed.note,
        tags: parsed.tags,
        updatedAt: Date.now(),
        deletedAt: null,
      };
      try {
        await db.financeTransactions.put(record);
      } catch (err) {
        console.error('[FinanceView] Lỗi thêm nhanh giao dịch:', err);
        setErrorMsg(
          err instanceof Error
            ? `Lỗi lưu giao dịch: ${err.message}`
            : 'Lỗi lưu giao dịch.'
        );
        throw err;
      }
    },
    [monthKey]
  );

  const handleSaveTx = useCallback(async (payload: FinanceTxFormPayload) => {
    setErrorMsg(null);
    const cleanDate = payload.date || getTodayKey();
    const record: FinanceTransaction = {
      id: payload.id || generateFinanceId('tx'),
      date: cleanDate,
      monthKey: cleanDate.slice(0, 7),
      type: payload.type,
      amount: sanitizeVnd(payload.amount),
      bucket: payload.bucket,
      categoryId: payload.categoryId,
      walletId: payload.walletId,
      toWalletId: payload.type === 'transfer' ? payload.toWalletId : undefined,
      note: payload.note,
      tags: payload.tags,
      updatedAt: Date.now(),
      deletedAt: null,
    };
    try {
      await db.financeTransactions.put(record);
    } catch (err) {
      console.error('[FinanceView] Lỗi lưu giao dịch:', err);
      setErrorMsg(
        err instanceof Error
          ? `Lỗi lưu giao dịch: ${err.message}`
          : 'Lỗi lưu giao dịch.'
      );
      throw err;
    }
  }, []);

  const handleSoftDeleteTx = useCallback(async (tx: FinanceTransaction) => {
    setErrorMsg(null);
    try {
      const now = Date.now();
      await db.financeTransactions.update(tx.id, {
        deletedAt: now,
        updatedAt: now,
      });
      setUndoTx(tx);
    } catch (err) {
      console.error('[FinanceView] Lỗi xóa mềm giao dịch:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể xóa giao dịch: ${err.message}`
          : 'Không thể xóa giao dịch.'
      );
    }
  }, []);

  const handleUndoDeleteTx = useCallback(async () => {
    if (!undoTx) return;
    setErrorMsg(null);
    try {
      await db.financeTransactions.update(undoTx.id, {
        deletedAt: null,
        updatedAt: Date.now(),
      });
      setUndoTx(null);
    } catch (err) {
      console.error('[FinanceView] Lỗi hoàn tác giao dịch:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể hoàn tác giao dịch: ${err.message}`
          : 'Không thể hoàn tác giao dịch.'
      );
    }
  }, [undoTx]);

  const handleSaveBudget = useCallback(
    async (payload: {
      monthKey: string;
      incomeTarget: number;
      fixedLimit: number;
      sinkingLimit: number;
      flexLimit: number;
    }) => {
      setErrorMsg(null);
      const record: FinanceBudget = {
        id: payload.monthKey,
        monthKey: payload.monthKey,
        cycleStartDay: 1,
        incomeTarget: sanitizeVnd(payload.incomeTarget),
        fixedLimit: sanitizeVnd(payload.fixedLimit),
        sinkingLimit: sanitizeVnd(payload.sinkingLimit),
        flexLimit: sanitizeVnd(payload.flexLimit),
        updatedAt: Date.now(),
        deletedAt: null,
      };
      try {
        await db.financeBudgets.put(record);
      } catch (err) {
        console.error('[FinanceView] Lỗi lưu ngân sách:', err);
        setErrorMsg(
          err instanceof Error
            ? `Không thể lưu ngân sách: ${err.message}`
            : 'Không thể lưu ngân sách.'
        );
        throw err;
      }
    },
    []
  );

  const handleSaveWallets = useCallback(
    async (nextWallets: FinanceWallet[]) => {
      setErrorMsg(null);
      try {
        const existing = await db.financeBudgets.get(FINANCE_CONFIG_BUDGET_ID);
        await db.financeBudgets.put({
          id: FINANCE_CONFIG_BUDGET_ID,
          monthKey: '_config',
          cycleStartDay: existing?.cycleStartDay ?? 1,
          incomeTarget: 0,
          fixedLimit: 0,
          sinkingLimit: 0,
          flexLimit: 0,
          wallets: nextWallets,
          updatedAt: Date.now(),
          deletedAt: null,
        });
      } catch (err) {
        console.error('[FinanceView] Lỗi lưu danh sách ví:', err);
        setErrorMsg(
          err instanceof Error
            ? `Không thể lưu thông tin ví: ${err.message}`
            : 'Không thể lưu thông tin ví.'
        );
        throw err;
      }
    },
    []
  );

  const handleSaveRecurring = useCallback(async (rec: FinanceRecurring) => {
    setErrorMsg(null);
    try {
      await db.financeRecurring.put(rec);
    } catch (err) {
      console.error('[FinanceView] Lỗi lưu khoản cố định:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể lưu khoản cố định: ${err.message}`
          : 'Không thể lưu khoản cố định.'
      );
      throw err;
    }
  }, []);

  const handleToggleRecurringActive = useCallback(async (rec: FinanceRecurring) => {
    setErrorMsg(null);
    try {
      await db.financeRecurring.update(rec.id, {
        active: !rec.active,
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.error('[FinanceView] Lỗi đổi trạng thái định kỳ:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể cập nhật khoản cố định: ${err.message}`
          : 'Không thể cập nhật khoản cố định.'
      );
    }
  }, []);

  const handleDeleteRecurring = useCallback(async (rec: FinanceRecurring) => {
    setErrorMsg(null);
    try {
      const now = Date.now();
      await db.financeRecurring.update(rec.id, {
        deletedAt: now,
        active: false,
        updatedAt: now,
      });
    } catch (err) {
      console.error('[FinanceView] Lỗi xóa mềm khoản cố định:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể xóa khoản cố định: ${err.message}`
          : 'Không thể xóa khoản cố định.'
      );
    }
  }, []);

  // Ghi nhận "Đã thanh toán" — tạo giao dịch + chặn trùng trong cùng kỳ (transaction nguyên tử)
  const handleMarkRecurringPaid = useCallback(
    async (rec: FinanceRecurring) => {
      setErrorMsg(null);
      try {
        await db.transaction(
          'rw',
          [db.financeRecurring, db.financeTransactions],
          async () => {
            const freshRec = await db.financeRecurring.get(rec.id);
            if (!freshRec || freshRec.deletedAt) return;

            const existingMonthTxs = await db.financeTransactions
              .where('monthKey')
              .equals(monthKey)
              .toArray();
            if (isRecurringPaidInMonth(freshRec, monthKey, existingMonthTxs)) {
              throw new Error(
                `"${freshRec.title}" đã được ghi nhận thanh toán trong ${formatMonthLabel(monthKey)}.`
              );
            }

            const now = Date.now();
            const today = getTodayKey();
            const payDate = today.startsWith(monthKey)
              ? today
              : buildDateInMonth(monthKey, freshRec.dayOfMonth);

            await db.financeTransactions.put({
              id: generateFinanceId('tx'),
              date: payDate,
              monthKey,
              type: freshRec.type,
              amount: sanitizeVnd(freshRec.amount),
              bucket: freshRec.bucket,
              categoryId: freshRec.categoryId,
              walletId: freshRec.walletId,
              note: `${freshRec.title} (${formatMonthLabel(monthKey)})`,
              tags: ['co-dinh'],
              recurringId: freshRec.id,
              updatedAt: now,
              deletedAt: null,
            });

            const nextMonth = shiftMonthKey(monthKey, 1);
            await db.financeRecurring.update(freshRec.id, {
              lastPaidDate: payDate,
              lastPaidMonthKey: monthKey,
              nextDueDate: buildDateInMonth(nextMonth, freshRec.dayOfMonth),
              updatedAt: now,
            });
          }
        );
      } catch (err) {
        console.error('[FinanceView] Lỗi ghi nhận thanh toán định kỳ:', err);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Không thể ghi nhận thanh toán khoản cố định.'
        );
      }
    },
    [monthKey]
  );

  const handleSaveCategory = useCallback(async (cat: FinanceCategory) => {
    setErrorMsg(null);
    try {
      await db.financeCategories.put(cat);
    } catch (err) {
      console.error('[FinanceView] Lỗi lưu danh mục:', err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể lưu danh mục.'
      );
      throw err;
    }
  }, []);

  const handleDeleteCategory = useCallback(async (cat: FinanceCategory) => {
    setErrorMsg(null);
    try {
      const now = Date.now();
      await db.financeCategories.update(cat.id, {
        deletedAt: now,
        updatedAt: now,
      });
    } catch (err) {
      console.error('[FinanceView] Lỗi xóa danh mục:', err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể xóa danh mục.'
      );
    }
  }, []);

  const handleSaveDebt = useCallback(async (debt: FinanceDebt) => {
    setErrorMsg(null);
    const { amount, paidAmount } = normalizeDebtAmounts(
      debt.amount,
      debt.paidAmount
    );
    const normalized: FinanceDebt = {
      ...debt,
      amount,
      paidAmount,
      status: paidAmount >= amount && amount > 0 ? 'settled' : 'open',
      updatedAt: Date.now(),
      deletedAt: null,
    };
    try {
      await db.financeDebts.put(normalized);
    } catch (err) {
      console.error('[FinanceView] Lỗi lưu công nợ:', err);
      setErrorMsg(
        err instanceof Error ? `Không thể lưu công nợ: ${err.message}` : 'Không thể lưu công nợ.'
      );
      throw err;
    }
  }, []);

  const handlePartialPayDebt = useCallback(
    async (debt: FinanceDebt, deltaAmount: number) => {
      setErrorMsg(null);
      const safeDelta = sanitizeVnd(deltaAmount);
      if (safeDelta <= 0) return;

      const { amount, paidAmount } = normalizeDebtAmounts(
        debt.amount,
        debt.paidAmount
      );
      const nextPaid = Math.min(amount, paidAmount + safeDelta);
      const nextStatus: 'open' | 'settled' =
        nextPaid >= amount ? 'settled' : 'open';

      try {
        await db.financeDebts.update(debt.id, {
          paidAmount: nextPaid,
          status: nextStatus,
          updatedAt: Date.now(),
        });
      } catch (err) {
        console.error('[FinanceView] Lỗi cập nhật trả/thu 1 phần:', err);
        setErrorMsg(
          err instanceof Error
            ? `Không thể cập nhật công nợ: ${err.message}`
            : 'Không thể cập nhật công nợ.'
        );
        throw err;
      }
    },
    []
  );

  const handleSettleDebt = useCallback(async (debt: FinanceDebt) => {
    setErrorMsg(null);
    const { amount } = normalizeDebtAmounts(debt.amount, debt.paidAmount);
    try {
      await db.financeDebts.update(debt.id, {
        paidAmount: amount,
        status: 'settled',
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.error('[FinanceView] Lỗi tất toán công nợ:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể tất toán công nợ: ${err.message}`
          : 'Không thể tất toán công nợ.'
      );
    }
  }, []);

  const handleDeleteDebt = useCallback(async (debt: FinanceDebt) => {
    setErrorMsg(null);
    try {
      const now = Date.now();
      await db.financeDebts.update(debt.id, {
        deletedAt: now,
        updatedAt: now,
      });
    } catch (err) {
      console.error('[FinanceView] Lỗi xóa mềm công nợ:', err);
      setErrorMsg(
        err instanceof Error
          ? `Không thể xóa khoản công nợ: ${err.message}`
          : 'Không thể xóa khoản công nợ.'
      );
    }
  }, []);

  const openNewTxModal = useCallback((type: FinanceTxType = 'expense') => {
    setEditingTx(null);
    setModalDefaultType(type);
    setTxModalOpen(true);
  }, []);

  const openEditTxModal = useCallback((tx: FinanceTransaction) => {
    setEditingTx(tx);
    setModalDefaultType(tx.type);
    setTxModalOpen(true);
  }, []);

  const subTabs: Array<{
    id: FinanceSubTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'today',
      label: 'Hôm nay',
      shortLabel: 'Hôm nay',
      icon: <CalendarDays size={14} />,
    },
    {
      id: 'plan',
      label: 'Kế hoạch',
      shortLabel: 'Kế hoạch',
      icon: <SlidersHorizontal size={14} />,
    },
    {
      id: 'ledger',
      label: 'Sổ & Ví',
      shortLabel: 'Sổ & Ví',
      icon: <BookOpen size={14} />,
    },
    {
      id: 'stats',
      label: 'Heo đất & Thống kê',
      shortLabel: 'Heo đất',
      icon: <PiggyBank size={14} />,
    },
  ];

  const activeSubTabLabel =
    subTabs.find((t) => t.id === subTab)?.label || 'Tổng quan';

  return (
    <div className={`fin-shell ${isMobile ? 'is-mobile' : ''}`}>
      {/* Header + Breadcrumb + Month Switcher */}
      <div className="fin-header">
        <div className="fin-header-left">
          {!isMobile && (
            <div className="fin-breadcrumb">
              <Wallet size={13} /> Tài chính <span>/</span>{' '}
              <strong>{activeSubTabLabel}</strong>
            </div>
          )}
          <h1 className="fin-page-title">
            💰 Kiểm soát Tài chính: Ngân sách &amp; Thu chi
          </h1>
        </div>

        <div className="fin-header-right">
          <div className="fin-month-nav">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              title="Tháng trước"
              aria-label="Tháng trước"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="fin-month-pill"
              onClick={() => setMonthKey(getCurrentMonthKey())}
              title="Quay về tháng hiện tại"
            >
              {formatMonthLabel(monthKey)}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              title="Tháng sau"
              aria-label="Tháng sau"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Trợ lý AI tích hợp trực tiếp trong mục Tài chính / Ví */}
      <FinanceAiPanel
        monthKey={monthKey}
        metrics={metrics}
        monthTxs={monthTxs}
        categories={categories}
        walletsWithBalance={walletsWithBalance}
        upcomingRecurrings={upcomingRecurrings}
        debts={debts}
        hideAmounts={hideAmounts}
        onOpenSettings={onOpenAiSettings}
      />

      {/* 4 Sub-tabs */}
      <div className="fin-subtabs" role="tablist" aria-label="Phân mục Tài chính">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            className={`fin-subtab-btn ${subTab === t.id ? 'active' : ''}`}
            onClick={() => setSubTab(t.id)}
          >
            {t.icon}
            <span>{isMobile ? t.shortLabel : t.label}</span>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="fin-error-banner" role="alert">
          <AlertTriangle size={15} />
          <span>{errorMsg}</span>
          <button
            type="button"
            className="fin-btn-mini"
            onClick={() => setErrorMsg(null)}
          >
            Đóng
          </button>
        </div>
      )}

      {undoTx && (
        <div className="fin-undo-banner">
          <span>
            Đã xóa giao dịch <strong>{undoTx.note}</strong> (
            {formatVnd(undoTx.amount, { hide: hideAmounts })}).
          </span>
          <div className="fin-undo-actions">
            <button
              type="button"
              className="fin-btn-mini primary"
              onClick={() => void handleUndoDeleteTx()}
            >
              <RotateCcw size={12} /> Hoàn tác
            </button>
            <button
              type="button"
              className="fin-btn-mini"
              onClick={() => setUndoTx(null)}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Bố cục chính 2 cột (Desktop) / 1 cột (Mobile) */}
      <div className="fin-workspace-grid">
        <div className="fin-main-col">
          {subTab === 'today' && (
            <FinanceTodayTab
              metrics={metrics}
              monthTxs={monthTxs}
              categories={categories}
              wallets={wallets}
              hideAmounts={hideAmounts}
              isMobile={isMobile}
              onToggleHideAmounts={toggleHideAmounts}
              onQuickAdd={handleQuickAdd}
              onOpenNewModal={() => openNewTxModal('expense')}
              onEditTx={openEditTxModal}
              onDeleteTx={handleSoftDeleteTx}
              onGoToPlan={() => setSubTab('plan')}
              onGoToLedger={() => setSubTab('ledger')}
            />
          )}

          {subTab === 'plan' && (
            <FinancePlanTab
              monthKey={monthKey}
              budget={monthBudget}
              prevBudget={prevMonthBudget}
              monthTxs={monthTxs}
              categories={categories}
              wallets={wallets}
              recurrings={recurrings}
              hideAmounts={hideAmounts}
              onSaveBudget={handleSaveBudget}
              onSaveRecurring={handleSaveRecurring}
              onToggleRecurringActive={handleToggleRecurringActive}
              onDeleteRecurring={handleDeleteRecurring}
              onMarkRecurringPaid={handleMarkRecurringPaid}
              onSaveCategory={handleSaveCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {subTab === 'ledger' && (
            <FinanceLedgerTab
              monthKey={monthKey}
              monthTxs={monthTxs}
              categories={categories}
              walletsWithBalance={walletsWithBalance}
              debts={debts}
              hideAmounts={hideAmounts}
              onOpenNewModal={openNewTxModal}
              onEditTx={openEditTxModal}
              onDeleteTx={handleSoftDeleteTx}
              onSaveWallets={handleSaveWallets}
              onSaveDebt={handleSaveDebt}
              onPartialPayDebt={handlePartialPayDebt}
              onSettleDebt={handleSettleDebt}
              onDeleteDebt={handleDeleteDebt}
            />
          )}

          {subTab === 'stats' && (
            <FinanceStatsTab
              monthKey={monthKey}
              monthTxs={monthTxs}
              categories={categories}
              metrics={metrics}
              hideAmounts={hideAmounts}
            />
          )}
        </div>

        {/* Cột phải Desktop (Khoản cố định sắp tới & Ví / Tài khoản — theo mockup) */}
        {!isMobile && (
          <aside className="fin-side-col">
            <section className="fin-card fin-side-card">
              <div className="fin-side-head">
                <h4>Khoản cố định sắp tới</h4>
                <button
                  type="button"
                  className="fin-link-btn"
                  onClick={() => setSubTab('plan')}
                >
                  Quản lý
                </button>
              </div>
              {upcomingRecurrings.length === 0 ? (
                <p className="fin-side-empty">
                  Không còn khoản cố định chưa trả trong {formatMonthLabel(monthKey)}.
                </p>
              ) : (
                <div className="fin-side-list">
                  {upcomingRecurrings.slice(0, 5).map((rec) => (
                    <div key={rec.id} className="fin-side-rec-item">
                      <div className="fin-side-rec-top">
                        <strong>{rec.title}</strong>
                        <span className="fin-text-expense">
                          {formatVnd(rec.amount, { hide: hideAmounts })}
                        </span>
                      </div>
                      <div className="fin-side-rec-bottom">
                        <span className="fin-meta-muted">
                          Ngày {rec.dayOfMonth}
                        </span>
                        <button
                          type="button"
                          className="fin-btn-mini primary"
                          onClick={() => void handleMarkRecurringPaid(rec)}
                        >
                          <Check size={11} /> Đã trả
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="fin-card fin-side-card">
              <div className="fin-side-head">
                <h4>Ví / Tài khoản</h4>
                <button
                  type="button"
                  className="fin-link-btn"
                  onClick={() => setSubTab('ledger')}
                >
                  Chi tiết
                </button>
              </div>
              <div className="fin-side-list">
                {walletsWithBalance.map((w) => (
                  <div key={w.id} className="fin-side-wallet-row">
                    <span>
                      {w.icon} {w.name}
                    </span>
                    <strong className={w.balance < 0 ? 'fin-text-expense' : ''}>
                      {formatVnd(w.balance, { hide: hideAmounts })}
                    </strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="fin-card fin-side-card fin-side-tip">
              <BarChart3 size={14} />
              <span>
                Dữ liệu lưu offline-first trên Dexie và tự động đồng bộ Firestore theo tháng (<code>fin_tx_YYYY_MM</code>).
              </span>
            </section>
          </aside>
        )}
      </div>

      {/* Nút + nổi trên iPhone/Mobile để thêm giao dịch đầy đủ hoặc chuyển ví */}
      {isMobile && (
        <button
          type="button"
          className="fin-mobile-fab"
          onClick={() => openNewTxModal('expense')}
          aria-label="Thêm giao dịch tài chính mới"
          title="Thêm giao dịch mới"
        >
          <Plus size={22} strokeWidth={2.5} />
        </button>
      )}

      <FinanceTxModal
        isOpen={txModalOpen}
        initialTx={editingTx}
        defaultType={modalDefaultType}
        defaultDate={
          getTodayKey().startsWith(monthKey)
            ? getTodayKey()
            : buildDateInMonth(monthKey, 1)
        }
        categories={categories}
        wallets={wallets}
        onClose={() => setTxModalOpen(false)}
        onSave={handleSaveTx}
      />
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  FinanceBudget,
  FinanceCategory,
  FinanceRecurring,
  FinanceTransaction,
  FinanceWallet,
} from '../../db';
import {
  BUCKET_META,
  buildDateInMonth,
  formatMonthLabel,
  formatVnd,
  generateFinanceId,
  isRecurringPaidInMonth,
  sanitizeVnd,
  shiftMonthKey,
} from '../../utils/financeUtils';

interface FinancePlanTabProps {
  monthKey: string;
  budget?: FinanceBudget | null;
  prevBudget?: FinanceBudget | null;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  wallets: FinanceWallet[];
  recurrings: FinanceRecurring[];
  hideAmounts: boolean;
  onSaveBudget: (payload: {
    monthKey: string;
    incomeTarget: number;
    fixedLimit: number;
    sinkingLimit: number;
    flexLimit: number;
  }) => Promise<void>;
  onSaveRecurring: (rec: FinanceRecurring) => Promise<void>;
  onToggleRecurringActive: (rec: FinanceRecurring) => Promise<void>;
  onDeleteRecurring: (rec: FinanceRecurring) => Promise<void>;
  onMarkRecurringPaid: (rec: FinanceRecurring) => Promise<void>;
  onSaveCategory: (cat: FinanceCategory) => Promise<void>;
  onDeleteCategory: (cat: FinanceCategory) => Promise<void>;
}

export function FinancePlanTab({
  monthKey,
  budget,
  prevBudget,
  monthTxs,
  categories,
  wallets,
  recurrings,
  hideAmounts,
  onSaveBudget,
  onSaveRecurring,
  onToggleRecurringActive,
  onDeleteRecurring,
  onMarkRecurringPaid,
  onSaveCategory,
  onDeleteCategory,
}: FinancePlanTabProps) {
  // Draft state ngân sách tháng tách khỏi useLiveQuery để không nhảy con trỏ hay ép về 0
  const [incomeDraft, setIncomeDraft] = useState('');
  const [fixedDraft, setFixedDraft] = useState('');
  const [sinkingDraft, setSinkingDraft] = useState('');
  const [flexDraft, setFlexDraft] = useState('');
  const [budgetSavedMsg, setBudgetSavedMsg] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);

  const isEditingBudgetRef = useRef(false);
  const loadedBudgetKeyRef = useRef<string>('');

  // State form Khoản cố định định kỳ
  const [recEditingId, setRecEditingId] = useState<string | null>(null);
  const [recTitle, setRecTitle] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recDay, setRecDay] = useState('5');
  const [recBucket, setRecBucket] = useState<'fixed' | 'sinking' | 'flex'>('fixed');
  const [recCatId, setRecCatId] = useState('cat_rent');
  const [recWalletId, setRecWalletId] = useState(wallets[0]?.id || 'wallet_bank');
  const [recError, setRecError] = useState<string | null>(null);

  // State form thêm Danh mục mới
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('🏷️');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [catBucket, setCatBucket] = useState<'fixed' | 'sinking' | 'flex'>('flex');
  const [catKeywords, setCatKeywords] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const isComposingRef = useRef(false);

  useEffect(() => {
    const stateKey = `${monthKey}:${budget?.updatedAt ?? 0}`;
    if (isEditingBudgetRef.current && loadedBudgetKeyRef.current.startsWith(`${monthKey}:`)) {
      return;
    }
    loadedBudgetKeyRef.current = stateKey;
    setIncomeDraft(budget?.incomeTarget ? String(budget.incomeTarget) : '');
    setFixedDraft(budget?.fixedLimit ? String(budget.fixedLimit) : '');
    setSinkingDraft(budget?.sinkingLimit ? String(budget.sinkingLimit) : '');
    setFlexDraft(budget?.flexLimit ? String(budget.flexLimit) : '');
    setBudgetSavedMsg(null);
    setBudgetError(null);
  }, [monthKey, budget]);

  const activeCategories = categories
    .filter((c) => !c.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const expenseCategories = activeCategories.filter((c) => c.type === 'expense');
  const activeRecurrings = recurrings
    .filter((r) => !r.deletedAt)
    .sort((a, b) => a.dayOfMonth - b.dayOfMonth);
  const activeMonthTxs = monthTxs.filter((tx) => !tx.deletedAt);

  const parsedIncome = sanitizeVnd(incomeDraft);
  const parsedFixed = sanitizeVnd(fixedDraft);
  const parsedSinking = sanitizeVnd(sinkingDraft);
  const parsedFlex = sanitizeVnd(flexDraft);
  const totalAllocated = parsedFixed + parsedSinking + parsedFlex;

  const handleBudgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetError(null);
    setBudgetSavedMsg(null);
    setSavingBudget(true);
    try {
      await onSaveBudget({
        monthKey,
        incomeTarget: parsedIncome,
        fixedLimit: parsedFixed,
        sinkingLimit: parsedSinking,
        flexLimit: parsedFlex,
      });
      isEditingBudgetRef.current = false;
      setBudgetSavedMsg(`Đã lưu ngân sách ${formatMonthLabel(monthKey)}!`);
    } catch (err) {
      console.error('[FinancePlanTab] Lỗi lưu ngân sách:', err);
      setBudgetError(
        err instanceof Error ? err.message : 'Không thể lưu ngân sách tháng.'
      );
    } finally {
      setSavingBudget(false);
    }
  };

  const handleCopyPrevBudget = () => {
    if (!prevBudget) return;
    setIncomeDraft(prevBudget.incomeTarget ? String(prevBudget.incomeTarget) : '');
    setFixedDraft(prevBudget.fixedLimit ? String(prevBudget.fixedLimit) : '');
    setSinkingDraft(prevBudget.sinkingLimit ? String(prevBudget.sinkingLimit) : '');
    setFlexDraft(prevBudget.flexLimit ? String(prevBudget.flexLimit) : '');
    setBudgetSavedMsg('Đã điền từ tháng trước — bấm "Lưu ngân sách" để áp dụng.');
  };

  const resetRecForm = () => {
    setRecEditingId(null);
    setRecTitle('');
    setRecAmount('');
    setRecDay('5');
    setRecBucket('fixed');
    setRecCatId(expenseCategories.find((c) => c.id === 'cat_rent')?.id || expenseCategories[0]?.id || 'cat_rent');
    setRecWalletId(wallets[0]?.id || 'wallet_bank');
    setRecError(null);
  };

  const startEditRec = (rec: FinanceRecurring) => {
    setRecEditingId(rec.id);
    setRecTitle(rec.title);
    setRecAmount(String(sanitizeVnd(rec.amount) || ''));
    setRecDay(String(rec.dayOfMonth || 1));
    setRecBucket(
      rec.bucket === 'sinking' || rec.bucket === 'flex' ? rec.bucket : 'fixed'
    );
    setRecCatId(rec.categoryId);
    setRecWalletId(rec.walletId);
    setRecError(null);
  };

  const handleRecSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposingRef.current) return;
    setRecError(null);

    const cleanTitle = recTitle.trim();
    const amount = sanitizeVnd(recAmount);
    const day = Math.min(31, Math.max(1, Math.round(Number(recDay) || 1)));

    if (!cleanTitle) {
      setRecError('Vui lòng nhập tên khoản cố định (vd: Tiền trọ, Điện nước).');
      return;
    }
    if (amount <= 0) {
      setRecError('Số tiền phải là số nguyên VND lớn hơn 0.');
      return;
    }

    const existing = recEditingId
      ? activeRecurrings.find((r) => r.id === recEditingId)
      : undefined;

    try {
      await onSaveRecurring({
        id: existing?.id || generateFinanceId('rec'),
        title: cleanTitle,
        amount,
        type: 'expense',
        bucket: recBucket,
        categoryId: recCatId || 'cat_rent',
        walletId: recWalletId || wallets[0]?.id || 'wallet_bank',
        dayOfMonth: day,
        frequency: 'monthly',
        nextDueDate: buildDateInMonth(monthKey, day),
        lastPaidDate: existing?.lastPaidDate,
        lastPaidMonthKey: existing?.lastPaidMonthKey,
        active: existing ? existing.active : true,
        updatedAt: Date.now(),
        deletedAt: null,
      });
      resetRecForm();
    } catch (err) {
      console.error('[FinancePlanTab] Lỗi lưu khoản cố định:', err);
      setRecError(
        err instanceof Error ? err.message : 'Không thể lưu khoản cố định.'
      );
    }
  };

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposingRef.current) return;
    setCatError(null);

    const cleanName = catName.trim();
    if (!cleanName) {
      setCatError('Nhập tên danh mục mới.');
      return;
    }
    const keywords = catKeywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await onSaveCategory({
        id: generateFinanceId('cat'),
        name: cleanName,
        icon: catIcon.trim() || '🏷️',
        color: catType === 'income' ? '#10b981' : BUCKET_META[catBucket].color,
        type: catType,
        defaultBucket: catType === 'income' ? 'income' : catBucket,
        keywords,
        isSystem: false,
        sortOrder: activeCategories.length + 1,
        updatedAt: Date.now(),
        deletedAt: null,
      });
      setCatName('');
      setCatKeywords('');
    } catch (err) {
      console.error('[FinancePlanTab] Lỗi thêm danh mục:', err);
      setCatError(err instanceof Error ? err.message : 'Không thể thêm danh mục.');
    }
  };

  return (
    <div className="fin-plan-stack">
      {/* 1. Thiết lập ngân sách tháng (3 giỏ Flex Budgeting) */}
      <section className="fin-card">
        <div className="fin-section-head">
          <div>
            <h3>Ngân sách {formatMonthLabel(monthKey)} (3 giỏ Flex Budgeting)</h3>
            <p className="fin-muted-sub">
              Đặt hạn mức nguyên VND cho từng giỏ để hệ thống tự tính "Hôm nay còn tiêu an toàn" &amp; Pace Bar.
            </p>
          </div>
          {prevBudget && (
            <button
              type="button"
              className="fin-btn-ghost"
              onClick={handleCopyPrevBudget}
              title={`Chép hạn mức từ ${formatMonthLabel(shiftMonthKey(monthKey, -1))}`}
            >
              <Copy size={13} /> Chép tháng trước
            </button>
          )}
        </div>

        <form className="fin-budget-form" onSubmit={(e) => void handleBudgetSubmit(e)}>
          <div className="fin-budget-grid">
            <div className="fin-field">
              <label>Dự kiến thu nhập tháng (VND)</label>
              <input
                type="text"
                inputMode="numeric"
                value={incomeDraft}
                onFocus={() => {
                  isEditingBudgetRef.current = true;
                }}
                onChange={(e) =>
                  setIncomeDraft(e.target.value.replace(/[^\d.,]/g, ''))
                }
                placeholder="Ví dụ: 5000000"
              />
              <span className="fin-field-hint">
                {formatVnd(parsedIncome, { hide: hideAmounts })}
              </span>
            </div>

            <div className="fin-field">
              <label>Giỏ Cố định (Fixed)</label>
              <input
                type="text"
                inputMode="numeric"
                value={fixedDraft}
                onFocus={() => {
                  isEditingBudgetRef.current = true;
                }}
                onChange={(e) =>
                  setFixedDraft(e.target.value.replace(/[^\d.,]/g, ''))
                }
                placeholder="Nhà trọ, điện nước, 4G..."
              />
              <span className="fin-field-hint">
                {formatVnd(parsedFixed, { hide: hideAmounts })}
              </span>
            </div>

            <div className="fin-field">
              <label>Giỏ Tích lũy (Sinking)</label>
              <input
                type="text"
                inputMode="numeric"
                value={sinkingDraft}
                onFocus={() => {
                  isEditingBudgetRef.current = true;
                }}
                onChange={(e) =>
                  setSinkingDraft(e.target.value.replace(/[^\d.,]/g, ''))
                }
                placeholder="Quỹ dự phòng, heo đất..."
              />
              <span className="fin-field-hint">
                {formatVnd(parsedSinking, { hide: hideAmounts })}
              </span>
            </div>

            <div className="fin-field">
              <label>Giỏ Linh hoạt (Flex)</label>
              <input
                type="text"
                inputMode="numeric"
                value={flexDraft}
                onFocus={() => {
                  isEditingBudgetRef.current = true;
                }}
                onChange={(e) =>
                  setFlexDraft(e.target.value.replace(/[^\d.,]/g, ''))
                }
                placeholder="Ăn uống, cà phê, đi lại..."
              />
              <span className="fin-field-hint">
                {formatVnd(parsedFlex, { hide: hideAmounts })}
              </span>
            </div>
          </div>

          <div className="fin-budget-footer">
            <div className="fin-budget-summary">
              Tổng phân bổ 3 giỏ:{' '}
              <strong>{formatVnd(totalAllocated, { hide: hideAmounts })}</strong>
              {parsedIncome > 0 && (
                <>
                  {' '}
                  · Còn dư chưa phân bổ:{' '}
                  <strong
                    className={
                      parsedIncome - totalAllocated < 0
                        ? 'fin-text-expense'
                        : 'fin-text-income'
                    }
                  >
                    {formatVnd(parsedIncome - totalAllocated, { hide: hideAmounts })}
                  </strong>
                </>
              )}
            </div>

            <button
              type="submit"
              className="fin-btn-primary"
              disabled={savingBudget}
            >
              <Check size={14} />
              {savingBudget ? 'Đang lưu...' : 'Lưu ngân sách tháng'}
            </button>
          </div>

          {budgetSavedMsg && <div className="fin-ok-inline">{budgetSavedMsg}</div>}
          {budgetError && <div className="fin-error-inline">{budgetError}</div>}
        </form>
      </section>

      {/* 2. Khoản cố định định kỳ (financeRecurring) */}
      <section className="fin-card">
        <div className="fin-section-head">
          <div>
            <h3>
              <CalendarClock size={15} /> Khoản cố định định kỳ
            </h3>
            <p className="fin-muted-sub">
              Bấm "Đã thanh toán" để tự tạo giao dịch tháng này (chặn bấm trùng trong cùng kỳ).
            </p>
          </div>
        </div>

        <form className="fin-rec-form" onSubmit={(e) => void handleRecSubmit(e)}>
          <input
            type="text"
            lang="vi"
            value={recTitle}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              setRecTitle(e.currentTarget.value);
            }}
            onChange={(e) => setRecTitle(e.target.value)}
            placeholder="Tên khoản (vd: Tiền trọ, Điện nước...)"
          />
          <input
            type="text"
            inputMode="numeric"
            value={recAmount}
            onChange={(e) => setRecAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            placeholder="Số tiền VND"
          />
          <input
            type="number"
            min={1}
            max={31}
            value={recDay}
            onChange={(e) => setRecDay(e.target.value)}
            title="Ngày đến hạn hàng tháng"
            placeholder="Ngày"
          />
          <select
            value={recBucket}
            onChange={(e) =>
              setRecBucket(e.target.value as 'fixed' | 'sinking' | 'flex')
            }
          >
            <option value="fixed">Cố định</option>
            <option value="sinking">Tích lũy</option>
            <option value="flex">Linh hoạt</option>
          </select>
          <select
            value={recWalletId}
            onChange={(e) => setRecWalletId(e.target.value)}
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <div className="fin-rec-form-btns">
            <button type="submit" className="fin-btn-primary">
              <Plus size={13} /> {recEditingId ? 'Cập nhật' : 'Thêm'}
            </button>
            {recEditingId && (
              <button
                type="button"
                className="fin-btn-ghost"
                onClick={resetRecForm}
              >
                Hủy
              </button>
            )}
          </div>
        </form>
        {recError && <div className="fin-error-inline">{recError}</div>}

        <div className="fin-rec-list">
          {activeRecurrings.length === 0 ? (
            <div className="fin-empty-hint">
              Chưa có khoản cố định nào. Thêm tiền trọ, điện nước, 4G để tự giữ quỹ mỗi tháng.
            </div>
          ) : (
            activeRecurrings.map((rec) => {
              const paid = isRecurringPaidInMonth(rec, monthKey, activeMonthTxs);
              const wallet = wallets.find((w) => w.id === rec.walletId);
              return (
                <div
                  key={rec.id}
                  className={`fin-rec-row ${!rec.active ? 'is-paused' : ''}`}
                >
                  <div className="fin-rec-info">
                    <div className="fin-rec-title">
                      <strong>{rec.title}</strong>
                      {!rec.active && (
                        <span className="fin-meta-pill">Đã ngừng</span>
                      )}
                      {paid && (
                        <span className="fin-paid-badge">
                          <CheckCircle2 size={11} /> Đã trả kỳ này
                        </span>
                      )}
                    </div>
                    <div className="fin-rec-sub">
                      <span className="fin-text-expense">
                        {formatVnd(rec.amount, { hide: hideAmounts })}
                      </span>{' '}
                      · Ngày {rec.dayOfMonth} hàng tháng ·{' '}
                      {BUCKET_META[
                        rec.bucket === 'sinking' || rec.bucket === 'flex'
                          ? rec.bucket
                          : 'fixed'
                      ].short}
                      {wallet ? ` · ${wallet.name}` : ''}
                    </div>
                  </div>

                  <div className="fin-rec-actions">
                    {rec.active && (
                      <button
                        type="button"
                        className={`fin-btn-mini ${paid ? 'is-done' : 'primary'}`}
                        disabled={paid}
                        onClick={() => void onMarkRecurringPaid(rec)}
                        title={
                          paid
                            ? 'Khoản này đã được thanh toán trong tháng này'
                            : 'Ghi nhận đã thanh toán và tạo giao dịch'
                        }
                      >
                        <Check size={12} />
                        {paid ? 'Đã thanh toán' : 'Đã thanh toán'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => void onToggleRecurringActive(rec)}
                      title={rec.active ? 'Ngừng định kỳ' : 'Bật lại định kỳ'}
                    >
                      {rec.active ? (
                        <PauseCircle size={14} />
                      ) : (
                        <PlayCircle size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => startEditRec(rec)}
                      title="Sửa khoản cố định"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="action-btn delete-btn"
                      onClick={() => void onDeleteRecurring(rec)}
                      title="Xóa khoản cố định"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. Danh mục Thu / Chi */}
      <section className="fin-card">
        <div className="fin-section-head">
          <h3>Danh mục Thu / Chi ({activeCategories.length})</h3>
        </div>

        <form className="fin-cat-form" onSubmit={(e) => void handleCatSubmit(e)}>
          <input
            type="text"
            className="fin-cat-icon-input"
            value={catIcon}
            onChange={(e) => setCatIcon(e.target.value)}
            maxLength={4}
            title="Biểu tượng emoji"
          />
          <input
            type="text"
            lang="vi"
            value={catName}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              setCatName(e.currentTarget.value);
            }}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="Tên danh mục mới..."
          />
          <select
            value={catType}
            onChange={(e) => setCatType(e.target.value as 'expense' | 'income')}
          >
            <option value="expense">Chi tiêu</option>
            <option value="income">Thu nhập</option>
          </select>
          {catType === 'expense' && (
            <select
              value={catBucket}
              onChange={(e) =>
                setCatBucket(e.target.value as 'fixed' | 'sinking' | 'flex')
              }
            >
              <option value="flex">Linh hoạt</option>
              <option value="fixed">Cố định</option>
              <option value="sinking">Tích lũy</option>
            </select>
          )}
          <input
            type="text"
            lang="vi"
            value={catKeywords}
            onChange={(e) => setCatKeywords(e.target.value)}
            placeholder="Từ khóa nhập nhanh (cách nhau dấu phẩy)"
          />
          <button type="submit" className="fin-btn-primary">
            <Plus size={13} /> Thêm
          </button>
        </form>
        {catError && <div className="fin-error-inline">{catError}</div>}

        <div className="fin-cat-grid">
          {activeCategories.map((cat) => (
            <div key={cat.id} className="fin-cat-pill-card">
              <span>
                {cat.icon} <strong>{cat.name}</strong>
              </span>
              <span className="fin-meta-pill">
                {cat.type === 'income'
                  ? 'Thu'
                  : BUCKET_META[
                      cat.defaultBucket === 'fixed' || cat.defaultBucket === 'sinking'
                        ? cat.defaultBucket
                        : 'flex'
                    ].short}
              </span>
              {!cat.isSystem && (
                <button
                  type="button"
                  className="action-btn delete-btn"
                  onClick={() => void onDeleteCategory(cat)}
                  title="Xóa danh mục tùy chỉnh"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

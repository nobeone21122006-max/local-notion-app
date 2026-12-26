import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Handshake,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  getTodayKey,
  type FinanceDebt,
  type FinanceDebtType,
  type FinanceWallet,
} from '../../db';
import {
  computeDebtTotals,
  formatVnd,
  generateFinanceId,
  normalizeDebtAmounts,
  sanitizeVnd,
} from '../../utils/financeUtils';

interface FinanceDebtsSectionProps {
  debts: FinanceDebt[];
  wallets: FinanceWallet[];
  hideAmounts: boolean;
  onSaveDebt: (debt: FinanceDebt) => Promise<void>;
  onPartialPayDebt: (debt: FinanceDebt, deltaAmount: number) => Promise<void>;
  onSettleDebt: (debt: FinanceDebt) => Promise<void>;
  onDeleteDebt: (debt: FinanceDebt) => Promise<void>;
}

export function FinanceDebtsSection({
  debts,
  wallets,
  hideAmounts,
  onSaveDebt,
  onPartialPayDebt,
  onSettleDebt,
  onDeleteDebt,
}: FinanceDebtsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'settled' | 'all'>('open');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Draft form state (IME-safe, không ép về 0 khi đang gõ)
  const [debtType, setDebtType] = useState<FinanceDebtType>('payable');
  const [personDraft, setPersonDraft] = useState('');
  const [amountDraft, setAmountDraft] = useState('');
  const [paidDraft, setPaidDraft] = useState('');
  const [walletId, setWalletId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline trả/thu một phần
  const [partialDebtId, setPartialDebtId] = useState<string | null>(null);
  const [partialAmountDraft, setPartialAmountDraft] = useState('');
  const [partialError, setPartialError] = useState<string | null>(null);

  const isComposingRef = useRef(false);
  const todayKey = getTodayKey();

  const activeDebts = useMemo(
    () =>
      debts
        .filter((d) => !d.deletedAt)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
            return a.dueDate.localeCompare(b.dueDate);
          }
          return b.updatedAt - a.updatedAt;
        }),
    [debts]
  );

  const totals = useMemo(() => computeDebtTotals(activeDebts), [activeDebts]);

  const filteredDebts = useMemo(() => {
    if (statusFilter === 'all') return activeDebts;
    return activeDebts.filter((d) => d.status === statusFilter);
  }, [activeDebts, statusFilter]);

  const walletMap = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  const resetForm = () => {
    setEditingId(null);
    setDebtType('payable');
    setPersonDraft('');
    setAmountDraft('');
    setPaidDraft('');
    setWalletId('');
    setDueDate('');
    setNoteDraft('');
    setFormError(null);
  };

  const openCreateForm = (type: FinanceDebtType = 'payable') => {
    resetForm();
    setDebtType(type);
    setFormOpen(true);
  };

  const openEditForm = (debt: FinanceDebt) => {
    const { amount, paidAmount } = normalizeDebtAmounts(
      debt.amount,
      debt.paidAmount
    );
    setEditingId(debt.id);
    setDebtType(debt.type);
    setPersonDraft(debt.person);
    setAmountDraft(amount > 0 ? String(amount) : '');
    setPaidDraft(paidAmount > 0 ? String(paidAmount) : '');
    setWalletId(debt.walletId || '');
    setDueDate(debt.dueDate || '');
    setNoteDraft(debt.note || '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposingRef.current) return;
    setFormError(null);

    const cleanPerson = personDraft.trim();
    const { amount, paidAmount } = normalizeDebtAmounts(
      amountDraft,
      editingId ? paidDraft : 0
    );

    if (!cleanPerson) {
      setFormError('Vui lòng nhập tên người vay / cho vay.');
      return;
    }
    if (amount <= 0) {
      setFormError('Số tiền phải là số nguyên VND lớn hơn 0.');
      return;
    }

    const nextStatus: 'open' | 'settled' =
      paidAmount >= amount ? 'settled' : 'open';

    setSaving(true);
    try {
      await onSaveDebt({
        id: editingId || generateFinanceId('debt'),
        type: debtType,
        person: cleanPerson,
        amount,
        paidAmount,
        walletId: walletId || undefined,
        dueDate: dueDate || undefined,
        status: nextStatus,
        note: noteDraft.trim() || undefined,
        updatedAt: Date.now(),
        deletedAt: null,
      });
      resetForm();
      setFormOpen(false);
    } catch (err) {
      console.error('[FinanceDebtsSection] Lỗi lưu công nợ:', err);
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu khoản công nợ.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePartialSubmit = async (e: React.FormEvent, debt: FinanceDebt) => {
    e.preventDefault();
    setPartialError(null);
    const delta = sanitizeVnd(partialAmountDraft);
    const { remaining } = normalizeDebtAmounts(debt.amount, debt.paidAmount);
    if (delta <= 0) {
      setPartialError('Nhập số tiền trả/thu > 0.');
      return;
    }
    if (delta > remaining) {
      setPartialError(
        `Số tiền vượt quá phần còn lại (${formatVnd(remaining)}).`
      );
      return;
    }

    try {
      await onPartialPayDebt(debt, delta);
      setPartialDebtId(null);
      setPartialAmountDraft('');
    } catch (err) {
      console.error('[FinanceDebtsSection] Lỗi ghi nhận trả/thu 1 phần:', err);
      setPartialError(
        err instanceof Error ? err.message : 'Không thể cập nhật khoản trả/thu.'
      );
    }
  };

  return (
    <section className="fin-card fin-debts-card">
      <div className="fin-section-head">
        <div>
          <h3>
            <Handshake size={15} /> Công nợ (Vay / Mượn)
          </h3>
          <p className="fin-muted-sub">
            Không tính vào Tổng Thu/Chi hay Pace Bar — chỉ cập nhật số dư ví nếu có chọn ví liên kết.
          </p>
        </div>

        <button
          type="button"
          className="fin-btn-primary"
          onClick={() => {
            if (formOpen && !editingId) {
              setFormOpen(false);
            } else {
              openCreateForm('payable');
            }
          }}
        >
          {formOpen && !editingId ? <X size={13} /> : <Plus size={13} />}
          {formOpen && !editingId ? 'Đóng' : 'Thêm công nợ'}
        </button>
      </div>

      {/* 2 thẻ tổng: Mình đang nợ & Người khác đang nợ */}
      <div className="fin-debt-summary-grid">
        <div
          className="fin-debt-kpi fin-debt-kpi--payable"
          onClick={() => openCreateForm('payable')}
          title="Bấm để thêm khoản mình đi vay / đang nợ"
        >
          <span className="fin-card-eyebrow">Mình đang nợ</span>
          <strong className="fin-debt-kpi-val fin-text-expense">
            {formatVnd(totals.payableTotal, { hide: hideAmounts })}
          </strong>
        </div>

        <div
          className="fin-debt-kpi fin-debt-kpi--receivable"
          onClick={() => openCreateForm('receivable')}
          title="Bấm để thêm khoản người khác đang nợ mình"
        >
          <span className="fin-card-eyebrow">Người khác đang nợ</span>
          <strong className="fin-debt-kpi-val fin-text-income">
            {formatVnd(totals.receivableTotal, { hide: hideAmounts })}
          </strong>
        </div>
      </div>

      {/* Form thêm / sửa gọn */}
      {formOpen && (
        <form
          className="fin-debt-form"
          onSubmit={(e) => void handleFormSubmit(e)}
        >
          <div className="fin-debt-type-toggle">
            <button
              type="button"
              className={`fin-type-seg-btn ${
                debtType === 'payable' ? 'active expense' : ''
              }`}
              onClick={() => setDebtType('payable')}
            >
              Mình đang nợ (Đi vay)
            </button>
            <button
              type="button"
              className={`fin-type-seg-btn ${
                debtType === 'receivable' ? 'active income' : ''
              }`}
              onClick={() => setDebtType('receivable')}
            >
              Người khác nợ (Cho vay)
            </button>
          </div>

          <div className="fin-debt-form-grid">
            <div className="fin-field">
              <label>Tên người</label>
              <input
                type="text"
                lang="vi"
                autoFocus
                value={personDraft}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  setPersonDraft(e.currentTarget.value);
                }}
                onChange={(e) => setPersonDraft(e.target.value)}
                placeholder="Ví dụ: Minh, Anh Hùng, Quỹ nhóm..."
              />
            </div>

            <div className="fin-field">
              <label>Tổng số tiền (VND)</label>
              <input
                type="text"
                inputMode="numeric"
                value={amountDraft}
                onChange={(e) =>
                  setAmountDraft(e.target.value.replace(/[^\d.,]/g, ''))
                }
                placeholder="Ví dụ: 500000"
              />
            </div>

            {editingId && (
              <div className="fin-field">
                <label>Đã trả / đã thu (VND)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={paidDraft}
                  onChange={(e) =>
                    setPaidDraft(e.target.value.replace(/[^\d.,]/g, ''))
                  }
                  placeholder="0"
                />
              </div>
            )}

            <div className="fin-field">
              <label>Ví liên kết (tuỳ chọn)</label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
              >
                <option value="">Không liên kết ví</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.icon} {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="fin-field">
              <label>Hạn trả (tuỳ chọn)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="fin-field">
              <label>Ghi chú (tuỳ chọn)</label>
              <input
                type="text"
                lang="vi"
                value={noteDraft}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  setNoteDraft(e.currentTarget.value);
                }}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Lý do vay/mượn..."
              />
            </div>
          </div>

          {formError && <div className="fin-error-inline">{formError}</div>}

          <div className="fin-debt-form-actions">
            <button
              type="button"
              className="fin-btn-ghost"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              disabled={saving}
            >
              Hủy
            </button>
            <button type="submit" className="fin-btn-primary" disabled={saving}>
              <Check size={13} />
              {saving ? 'Đang lưu...' : editingId ? 'Cập nhật' : 'Lưu công nợ'}
            </button>
          </div>
        </form>
      )}

      {/* Bộ lọc trạng thái */}
      <div className="fin-debt-filter-row">
        <button
          type="button"
          className={`fin-cat-chip ${statusFilter === 'open' ? 'active' : ''}`}
          onClick={() => setStatusFilter('open')}
        >
          Đang mở ({totals.openCount})
        </button>
        <button
          type="button"
          className={`fin-cat-chip ${statusFilter === 'settled' ? 'active' : ''}`}
          onClick={() => setStatusFilter('settled')}
        >
          Đã tất toán (
          {activeDebts.filter((d) => d.status === 'settled').length})
        </button>
        <button
          type="button"
          className={`fin-cat-chip ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          Tất cả ({activeDebts.length})
        </button>
      </div>

      {/* Danh sách khoản công nợ */}
      {filteredDebts.length === 0 ? (
        <div className="fin-empty-hint">
          {statusFilter === 'open'
            ? 'Không có khoản công nợ nào đang mở.'
            : 'Chưa có dữ liệu công nợ phù hợp.'}
        </div>
      ) : (
        <div className="fin-debt-list">
          {filteredDebts.map((debt) => {
            const { amount, paidAmount, remaining } = normalizeDebtAmounts(
              debt.amount,
              debt.paidAmount
            );
            const pct =
              amount > 0 ? Math.min(100, Math.round((paidAmount / amount) * 100)) : 100;
            const isOverdue =
              debt.status === 'open' && Boolean(debt.dueDate && debt.dueDate < todayKey);
            const linkedWallet = debt.walletId ? walletMap.get(debt.walletId) : null;
            const isPartialOpen = partialDebtId === debt.id;

            return (
              <div
                key={debt.id}
                className={`fin-debt-row ${
                  debt.status === 'settled' ? 'is-settled' : ''
                }`}
              >
                <div className="fin-debt-row-top">
                  <div className="fin-debt-info">
                    <div className="fin-debt-title-line">
                      <span
                        className={`fin-preview-badge ${
                          debt.type === 'payable' ? 'expense' : 'income'
                        }`}
                      >
                        {debt.type === 'payable' ? 'Mình nợ' : 'Cho vay'}
                      </span>
                      <strong>{debt.person}</strong>
                      {debt.status === 'settled' && (
                        <span className="fin-paid-badge">
                          <CheckCircle2 size={11} /> Đã tất toán
                        </span>
                      )}
                      {isOverdue && (
                        <span className="fin-overdue-badge">Quá hạn</span>
                      )}
                    </div>

                    <div className="fin-debt-meta">
                      <span>
                        Còn lại:{' '}
                        <strong
                          className={
                            debt.type === 'payable'
                              ? 'fin-text-expense'
                              : 'fin-text-income'
                          }
                        >
                          {formatVnd(remaining, { hide: hideAmounts })}
                        </strong>{' '}
                        / {formatVnd(amount, { hide: hideAmounts })}
                      </span>
                      {linkedWallet && (
                        <span className="fin-meta-pill">
                          {linkedWallet.icon} {linkedWallet.name}
                        </span>
                      )}
                      {debt.dueDate && (
                        <span className="fin-meta-muted">
                          Hạn: {debt.dueDate.split('-').reverse().join('/')}
                        </span>
                      )}
                      {debt.note && (
                        <span className="fin-meta-muted">· {debt.note}</span>
                      )}
                    </div>
                  </div>

                  <div className="fin-debt-actions">
                    {debt.status === 'open' && remaining > 0 && (
                      <>
                        <button
                          type="button"
                          className="fin-btn-mini"
                          onClick={() => {
                            if (isPartialOpen) {
                              setPartialDebtId(null);
                            } else {
                              setPartialDebtId(debt.id);
                              setPartialAmountDraft('');
                              setPartialError(null);
                            }
                          }}
                          title="Ghi nhận trả/thu một phần"
                        >
                          <Coins size={12} />
                          {debt.type === 'payable' ? 'Trả 1 phần' : 'Thu 1 phần'}
                        </button>
                        <button
                          type="button"
                          className="fin-btn-mini primary"
                          onClick={() => void onSettleDebt(debt)}
                          title="Đánh dấu đã tất toán toàn bộ phần còn lại"
                        >
                          <Check size={12} /> Tất toán
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => openEditForm(debt)}
                      title="Sửa khoản công nợ"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="action-btn delete-btn"
                      onClick={() => void onDeleteDebt(debt)}
                      title="Xóa mềm khoản công nợ"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Thanh tiến độ trả/thu */}
                {amount > 0 && (
                  <div className="fin-bar-track fin-debt-progress">
                    <div
                      className="fin-bar-fill"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          debt.status === 'settled'
                            ? 'var(--fin-income)'
                            : debt.type === 'payable'
                            ? 'var(--accent-coral)'
                            : 'var(--fin-transfer)',
                      }}
                    />
                  </div>
                )}

                {/* Ô nhập trả / thu một phần inline */}
                {isPartialOpen && (
                  <form
                    className="fin-partial-form"
                    onSubmit={(e) => void handlePartialSubmit(e, debt)}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      value={partialAmountDraft}
                      onChange={(e) => {
                        setPartialAmountDraft(
                          e.target.value.replace(/[^\d.,]/g, '')
                        );
                        setPartialError(null);
                      }}
                      placeholder={`Nhập số tiền (tối đa ${formatVnd(remaining)})...`}
                    />
                    <button type="submit" className="fin-btn-mini primary">
                      <Check size={12} /> Xác nhận
                    </button>
                    <button
                      type="button"
                      className="fin-btn-mini"
                      onClick={() => {
                        setPartialDebtId(null);
                        setPartialError(null);
                      }}
                    >
                      Hủy
                    </button>
                    {partialError && (
                      <span className="fin-partial-err">{partialError}</span>
                    )}
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

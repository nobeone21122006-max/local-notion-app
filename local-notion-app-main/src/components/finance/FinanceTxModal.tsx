import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Check, X } from 'lucide-react';
import {
  getTodayKey,
  type FinanceBucket,
  type FinanceCategory,
  type FinanceTransaction,
  type FinanceTxType,
  type FinanceWallet,
} from '../../db';
import {
  BUCKET_META,
  formatVnd,
  sanitizeVnd,
} from '../../utils/financeUtils';

export interface FinanceTxFormPayload {
  id?: string;
  date: string;
  type: FinanceTxType;
  amount: number;
  bucket: FinanceBucket;
  categoryId: string;
  walletId: string;
  toWalletId?: string;
  note: string;
  tags: string[];
}

interface FinanceTxModalProps {
  isOpen: boolean;
  initialTx?: FinanceTransaction | null;
  defaultType?: FinanceTxType;
  defaultDate?: string;
  categories: FinanceCategory[];
  wallets: FinanceWallet[];
  onClose: () => void;
  onSave: (payload: FinanceTxFormPayload) => Promise<void>;
}

export function FinanceTxModal({
  isOpen,
  initialTx,
  defaultType = 'expense',
  defaultDate,
  categories,
  wallets,
  onClose,
  onSave,
}: FinanceTxModalProps) {
  const [txType, setTxType] = useState<FinanceTxType>(defaultType);
  const [amountDraft, setAmountDraft] = useState('');
  const [dateDraft, setDateDraft] = useState(defaultDate || getTodayKey());
  const [categoryId, setCategoryId] = useState('');
  const [bucket, setBucket] = useState<'fixed' | 'sinking' | 'flex'>('flex');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isComposingRef = useRef(false);

  const activeCategories = categories.filter((c) => !c.deletedAt);
  const expenseCategories = activeCategories.filter((c) => c.type === 'expense');
  const incomeCategories = activeCategories.filter((c) => c.type === 'income');

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSaving(false);

    const firstWallet = wallets[0]?.id || 'wallet_cash';
    const secondWallet = wallets[1]?.id || firstWallet;

    if (initialTx) {
      setTxType(initialTx.type);
      setAmountDraft(String(sanitizeVnd(initialTx.amount) || ''));
      setDateDraft(initialTx.date || getTodayKey());
      setCategoryId(initialTx.categoryId);
      setBucket(
        initialTx.bucket === 'fixed' || initialTx.bucket === 'sinking'
          ? initialTx.bucket
          : 'flex'
      );
      setWalletId(initialTx.walletId || firstWallet);
      setToWalletId(initialTx.toWalletId || secondWallet);
      setNoteDraft(initialTx.note || '');
      setTagsDraft((initialTx.tags || []).map((t) => `#${t}`).join(' '));
      return;
    }

    setTxType(defaultType);
    setAmountDraft('');
    setDateDraft(defaultDate || getTodayKey());
    const initCat =
      defaultType === 'income' ? incomeCategories[0] : expenseCategories[0];
    setCategoryId(initCat?.id || '');
    setBucket(
      initCat?.defaultBucket === 'fixed' || initCat?.defaultBucket === 'sinking'
        ? initCat.defaultBucket
        : 'flex'
    );
    setWalletId(firstWallet);
    setToWalletId(secondWallet);
    setNoteDraft('');
    setTagsDraft('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTx?.id, defaultType, defaultDate]);

  if (!isOpen) return null;

  const currentTypeCategories =
    txType === 'income' ? incomeCategories : expenseCategories;

  const handleSwitchType = (nextType: FinanceTxType) => {
    setTxType(nextType);
    setError(null);
    if (nextType === 'income') {
      const cat = incomeCategories[0];
      if (cat) setCategoryId(cat.id);
    } else if (nextType === 'expense') {
      const cat = expenseCategories[0];
      if (cat) {
        setCategoryId(cat.id);
        setBucket(
          cat.defaultBucket === 'fixed' || cat.defaultBucket === 'sinking'
            ? cat.defaultBucket
            : 'flex'
        );
      }
    }
  };

  const handleCategoryChange = (nextCatId: string) => {
    setCategoryId(nextCatId);
    const found = activeCategories.find((c) => c.id === nextCatId);
    if (
      found &&
      txType === 'expense' &&
      (found.defaultBucket === 'fixed' ||
        found.defaultBucket === 'sinking' ||
        found.defaultBucket === 'flex')
    ) {
      setBucket(found.defaultBucket);
    }
  };

  const parsedAmount = sanitizeVnd(amountDraft);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposingRef.current) return;
    setError(null);

    if (parsedAmount <= 0) {
      setError('Vui lòng nhập số tiền nguyên VND lớn hơn 0.');
      return;
    }

    if (!walletId) {
      setError('Vui lòng chọn ví nguồn.');
      return;
    }

    if (txType === 'transfer') {
      if (!toWalletId || toWalletId === walletId) {
        setError('Ví đích phải khác ví nguồn khi chuyển khoản nội bộ.');
        return;
      }
    }

    const parsedTags = Array.from(
      new Set(
        tagsDraft
          .split(/[\s,;]+/)
          .map((t) => t.replace(/^#+/, '').trim())
          .filter(Boolean)
      )
    );

    const finalBucket: FinanceBucket =
      txType === 'income'
        ? 'income'
        : txType === 'transfer'
        ? 'transfer'
        : bucket;

    const finalCategoryId =
      txType === 'transfer'
        ? 'transfer'
        : categoryId || currentTypeCategories[0]?.id || 'cat_other_expense';

    const fromWalletName =
      wallets.find((w) => w.id === walletId)?.name || 'Ví nguồn';
    const toWalletName =
      wallets.find((w) => w.id === toWalletId)?.name || 'Ví đích';
    const catName =
      activeCategories.find((c) => c.id === finalCategoryId)?.name || '';

    const finalNote =
      noteDraft.trim() ||
      (txType === 'transfer'
        ? `${fromWalletName} → ${toWalletName}`
        : catName || (txType === 'income' ? 'Thu nhập' : 'Chi tiêu'));

    setSaving(true);
    try {
      await onSave({
        id: initialTx?.id,
        date: dateDraft || getTodayKey(),
        type: txType,
        amount: parsedAmount,
        bucket: finalBucket,
        categoryId: finalCategoryId,
        walletId,
        toWalletId: txType === 'transfer' ? toWalletId : undefined,
        note: finalNote,
        tags: parsedTags,
      });
      onClose();
    } catch (err) {
      console.error('[FinanceTxModal] Lỗi lưu giao dịch:', err);
      setError(
        err instanceof Error
          ? `Không thể lưu giao dịch: ${err.message}`
          : 'Không thể lưu giao dịch. Vui lòng thử lại.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 9920 }} onClick={onClose}>
      <form
        className="event-modal fin-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div className="modal-header">
          <span>
            {initialTx ? 'Chỉnh sửa giao dịch' : 'Thêm giao dịch mới'}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={16} />
          </button>
        </div>

        {/* Chọn loại giao dịch */}
        <div className="fin-type-segment" role="tablist">
          <button
            type="button"
            className={`fin-type-seg-btn ${txType === 'expense' ? 'active expense' : ''}`}
            onClick={() => handleSwitchType('expense')}
          >
            Chi tiêu
          </button>
          <button
            type="button"
            className={`fin-type-seg-btn ${txType === 'income' ? 'active income' : ''}`}
            onClick={() => handleSwitchType('income')}
          >
            Thu nhập
          </button>
          <button
            type="button"
            className={`fin-type-seg-btn ${txType === 'transfer' ? 'active transfer' : ''}`}
            onClick={() => handleSwitchType('transfer')}
          >
            <ArrowRightLeft size={13} /> Chuyển ví
          </button>
        </div>

        <div className="fin-modal-body">
          <div className="fin-form-row-2">
            <div className="fin-field">
              <label>Số tiền (VND)</label>
              <input
                type="text"
                inputMode="numeric"
                lang="vi"
                autoFocus
                value={amountDraft}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d.,]/g, '');
                  setAmountDraft(cleaned);
                }}
                placeholder="Ví dụ: 35000 hoặc 250.000"
              />
              {parsedAmount > 0 && (
                <span className="fin-field-hint">
                  = {formatVnd(parsedAmount)}
                </span>
              )}
            </div>

            <div className="fin-field">
              <label>Ngày giao dịch</label>
              <input
                type="date"
                value={dateDraft}
                onChange={(e) => setDateDraft(e.target.value)}
              />
            </div>
          </div>

          {txType === 'transfer' ? (
            <div className="fin-form-row-2">
              <div className="fin-field">
                <label>Từ ví (nguồn)</label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.icon} {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fin-field">
                <label>Sang ví (đích)</label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.icon} {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <>
              <div className="fin-form-row-2">
                <div className="fin-field">
                  <label>Danh mục</label>
                  <select
                    value={categoryId}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                  >
                    {currentTypeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="fin-field">
                  <label>Ví / Tài khoản</label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.icon} {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {txType === 'expense' && (
                <div className="fin-field">
                  <label>Giỏ ngân sách (Flex Budgeting)</label>
                  <div className="fin-bucket-pills">
                    {(['flex', 'fixed', 'sinking'] as const).map((bKey) => (
                      <button
                        key={bKey}
                        type="button"
                        className={`fin-bucket-pill ${bucket === bKey ? 'active' : ''}`}
                        onClick={() => setBucket(bKey)}
                      >
                        <span
                          className="fin-dot"
                          style={{ backgroundColor: BUCKET_META[bKey].color }}
                        />
                        {BUCKET_META[bKey].short}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="fin-field">
            <label>Mô tả / Ghi chú</label>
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
              placeholder={
                txType === 'transfer'
                  ? 'Ví dụ: Rút tiền mặt từ MoMo'
                  : 'Ví dụ: Cà phê sáng cùng CLB'
              }
            />
          </div>

          <div className="fin-field">
            <label>Tags (cách nhau bằng dấu cách hoặc phẩy)</label>
            <input
              type="text"
              lang="vi"
              value={tagsDraft}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                isComposingRef.current = false;
                setTagsDraft(e.currentTarget.value);
              }}
              onChange={(e) => setTagsDraft(e.target.value)}
              placeholder="#clb #on-thi"
            />
          </div>

          {txType === 'transfer' && (
            <p className="fin-transfer-note">
              Chuyển ví nội bộ chỉ thay đổi số dư giữa 2 ví, không tính vào Tổng thu hay Đã chi.
            </p>
          )}

          {error && <div className="fin-error-inline">{error}</div>}
        </div>

        <div className="fin-modal-footer">
          <button
            type="button"
            className="fin-btn-ghost"
            onClick={onClose}
            disabled={saving}
          >
            Hủy
          </button>
          <button type="submit" className="fin-btn-primary" disabled={saving}>
            <Check size={14} />
            {saving ? 'Đang lưu...' : initialTx ? 'Cập nhật' : 'Lưu giao dịch'}
          </button>
        </div>
      </form>
    </div>
  );
}

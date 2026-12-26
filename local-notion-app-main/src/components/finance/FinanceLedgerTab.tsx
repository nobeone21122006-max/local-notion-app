import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FinanceCategory,
  FinanceDebt,
  FinanceTransaction,
  FinanceTxType,
  FinanceWallet,
} from '../../db';
import {
  exportFinanceTransactionsCsv,
  formatRelativeDateVi,
  formatVnd,
  sanitizeSignedVnd,
  stripDiacritics,
} from '../../utils/financeUtils';
import { FinanceDebtsSection } from './FinanceDebtsSection';

interface FinanceLedgerTabProps {
  monthKey: string;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  walletsWithBalance: Array<FinanceWallet & { balance: number }>;
  debts: FinanceDebt[];
  hideAmounts: boolean;
  onOpenNewModal: (type?: FinanceTxType) => void;
  onEditTx: (tx: FinanceTransaction) => void;
  onDeleteTx: (tx: FinanceTransaction) => Promise<void>;
  onSaveWallets: (nextWallets: FinanceWallet[]) => Promise<void>;
  onSaveDebt: (debt: FinanceDebt) => Promise<void>;
  onPartialPayDebt: (debt: FinanceDebt, deltaAmount: number) => Promise<void>;
  onSettleDebt: (debt: FinanceDebt) => Promise<void>;
  onDeleteDebt: (debt: FinanceDebt) => Promise<void>;
}

export function FinanceLedgerTab({
  monthKey,
  monthTxs,
  categories,
  walletsWithBalance,
  debts,
  hideAmounts,
  onOpenNewModal,
  onEditTx,
  onDeleteTx,
  onSaveWallets,
  onSaveDebt,
  onPartialPayDebt,
  onSettleDebt,
  onDeleteDebt,
}: FinanceLedgerTabProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | FinanceTxType>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [walletFilter, setWalletFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Chỉnh sửa số dư đầu kỳ / tên ví
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [walletNameDraft, setWalletNameDraft] = useState('');
  const [walletInitDraft, setWalletInitDraft] = useState('');
  const [walletErr, setWalletErr] = useState<string | null>(null);

  const activeTxs = useMemo(
    () => monthTxs.filter((tx) => !tx.deletedAt),
    [monthTxs]
  );

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const walletMap = useMemo(
    () => new Map(walletsWithBalance.map((w) => [w.id, w])),
    [walletsWithBalance]
  );

  const allTagsInMonth = useMemo(() => {
    const set = new Set<string>();
    for (const tx of activeTxs) {
      for (const t of tx.tags || []) {
        if (t) set.add(t);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeTxs]);

  const filteredTxs = useMemo(() => {
    const qNorm = stripDiacritics(searchQuery.trim());
    return activeTxs
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (catFilter !== 'all' && tx.categoryId !== catFilter) return false;
        if (
          walletFilter !== 'all' &&
          tx.walletId !== walletFilter &&
          tx.toWalletId !== walletFilter
        ) {
          return false;
        }
        if (tagFilter !== 'all' && !(tx.tags || []).includes(tagFilter)) {
          return false;
        }
        if (qNorm) {
          const catName = catMap.get(tx.categoryId)?.name || '';
          const hay = stripDiacritics(
            `${tx.note} ${catName} ${(tx.tags || []).join(' ')}`
          );
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt - a.updatedAt
      );
  }, [activeTxs, typeFilter, catFilter, walletFilter, tagFilter, searchQuery, catMap]);

  const totalAssets = useMemo(
    () => walletsWithBalance.reduce((sum, w) => sum + w.balance, 0),
    [walletsWithBalance]
  );

  const startEditWallet = (w: FinanceWallet) => {
    setEditingWalletId(w.id);
    setWalletNameDraft(w.name);
    setWalletInitDraft(String(w.initialBalance || 0));
    setWalletErr(null);
  };

  const commitWalletEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWalletId) return;
    const cleanName = walletNameDraft.trim();
    if (!cleanName) {
      setWalletErr('Tên ví không được để trống.');
      return;
    }
    const initBal = sanitizeSignedVnd(walletInitDraft.replace(/[^\d-]/g, ''));
    try {
      const next = walletsWithBalance.map(({ balance: _b, ...w }) =>
        w.id === editingWalletId
          ? { ...w, name: cleanName, initialBalance: initBal }
          : w
      );
      await onSaveWallets(next);
      setEditingWalletId(null);
    } catch (err) {
      console.error('[FinanceLedgerTab] Lỗi cập nhật ví:', err);
      setWalletErr(err instanceof Error ? err.message : 'Không thể lưu ví.');
    }
  };

  return (
    <div className="fin-ledger-stack">
      {/* 1. Các Ví & Chuyển ví nội bộ */}
      <section className="fin-card">
        <div className="fin-section-head">
          <div>
            <h3>
              Ví &amp; Tài khoản · Tổng:{' '}
              <span className="fin-text-accent">
                {formatVnd(totalAssets, { hide: hideAmounts })}
              </span>
            </h3>
            <p className="fin-muted-sub">
              Số dư = Số dư đầu kỳ + Thu − Chi ± Chuyển ví. Bấm biểu tượng bút để chỉnh số dư đầu kỳ.
            </p>
          </div>
          <div className="fin-head-actions">
            <button
              type="button"
              className="fin-btn-ghost"
              onClick={() => onOpenNewModal('transfer')}
            >
              <ArrowRightLeft size={13} /> Chuyển ví
            </button>
            <button
              type="button"
              className="fin-btn-primary"
              onClick={() => onOpenNewModal('expense')}
            >
              <Plus size={13} /> Thêm giao dịch
            </button>
          </div>
        </div>

        <div className="fin-wallets-grid">
          {walletsWithBalance.map((w) =>
            editingWalletId === w.id ? (
              <form
                key={w.id}
                className="fin-wallet-card fin-wallet-card--editing"
                onSubmit={(e) => void commitWalletEdit(e)}
              >
                <input
                  type="text"
                  lang="vi"
                  value={walletNameDraft}
                  onChange={(e) => setWalletNameDraft(e.target.value)}
                  placeholder="Tên ví..."
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={walletInitDraft}
                  onChange={(e) =>
                    setWalletInitDraft(e.target.value.replace(/[^\d-]/g, ''))
                  }
                  placeholder="Số dư đầu kỳ (VND)"
                />
                <div className="fin-wallet-edit-btns">
                  <button type="submit" className="fin-btn-mini primary">
                    <Check size={12} /> Lưu
                  </button>
                  <button
                    type="button"
                    className="fin-btn-mini"
                    onClick={() => setEditingWalletId(null)}
                  >
                    <X size={12} /> Hủy
                  </button>
                </div>
                {walletErr && <div className="fin-error-inline">{walletErr}</div>}
              </form>
            ) : (
              <div
                key={w.id}
                className={`fin-wallet-card ${
                  walletFilter === w.id ? 'is-active' : ''
                }`}
                onClick={() =>
                  setWalletFilter((cur) => (cur === w.id ? 'all' : w.id))
                }
              >
                <div className="fin-wallet-top">
                  <span>
                    {w.icon} <strong>{w.name}</strong>
                  </span>
                  <button
                    type="button"
                    className="action-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      startEditWallet(w);
                    }}
                    title="Chỉnh tên & số dư đầu kỳ"
                  >
                    <Pencil size={12} />
                  </button>
                </div>
                <strong
                  className={`fin-wallet-balance ${
                    w.balance < 0 ? 'fin-text-expense' : ''
                  }`}
                >
                  {formatVnd(w.balance, { hide: hideAmounts })}
                </strong>
                <span className="fin-wallet-sub">
                  Đầu kỳ: {formatVnd(w.initialBalance, { hide: hideAmounts })}
                </span>
              </div>
            )
          )}
        </div>
      </section>

      {/* 2. Mục Công nợ (Vay / Mượn) gọn trong Sổ & Ví */}
      <FinanceDebtsSection
        debts={debts}
        wallets={walletsWithBalance}
        hideAmounts={hideAmounts}
        onSaveDebt={onSaveDebt}
        onPartialPayDebt={onPartialPayDebt}
        onSettleDebt={onSettleDebt}
        onDeleteDebt={onDeleteDebt}
      />

      {/* 3. Bộ lọc sổ giao dịch & Xuất CSV */}
      <section className="fin-card">
        <div className="fin-section-head">
          <h3>Sổ giao dịch ({filteredTxs.length})</h3>
          <button
            type="button"
            className="fin-btn-ghost"
            onClick={() =>
              exportFinanceTransactionsCsv(
                filteredTxs,
                categories,
                walletsWithBalance,
                monthKey
              )
            }
            disabled={filteredTxs.length === 0}
            title="Xuất danh sách đang lọc ra tệp CSV UTF-8 BOM (mở chuẩn trên Excel)"
          >
            <Download size={13} /> Xuất .csv
          </button>
        </div>

        <div className="fin-filter-bar">
          <div className="fin-search-wrap">
            <Search size={14} />
            <input
              type="text"
              lang="vi"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mô tả, danh mục, #tag..."
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | FinanceTxType)}
          >
            <option value="all">Tất cả loại</option>
            <option value="expense">Chi tiêu</option>
            <option value="income">Thu nhập</option>
            <option value="transfer">Chuyển ví</option>
          </select>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="all">Tất cả danh mục</option>
            {categories
              .filter((c) => !c.deletedAt)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </select>

          <select
            value={walletFilter}
            onChange={(e) => setWalletFilter(e.target.value)}
          >
            <option value="all">Tất cả ví</option>
            {walletsWithBalance.map((w) => (
              <option key={w.id} value={w.id}>
                {w.icon} {w.name}
              </option>
            ))}
          </select>

          {allTagsInMonth.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            >
              <option value="all">Tất cả #tag</option>
              {allTagsInMonth.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredTxs.length === 0 ? (
          <div className="fin-empty-hint">
            Không có giao dịch nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="fin-tx-list">
            {filteredTxs.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              const fromW = walletMap.get(tx.walletId);
              const toW = tx.toWalletId ? walletMap.get(tx.toWalletId) : null;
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
                      {tx.type === 'transfer' && fromW && toW
                        ? `${fromW.name} → ${toW.name}${
                            tx.note && tx.note !== `${fromW.name} → ${toW.name}`
                              ? ` · ${tx.note}`
                              : ''
                          }`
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
                      <span className="fin-meta-pill">
                        {tx.type === 'transfer'
                          ? 'Chuyển ví'
                          : cat?.name || 'Khác'}
                      </span>
                      {fromW && tx.type !== 'transfer' && (
                        <span className="fin-meta-muted">{fromW.name}</span>
                      )}
                      {(tx.tags || []).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className="fin-tag-pill fin-tag-btn"
                          onClick={() =>
                            setTagFilter((cur) => (cur === t ? 'all' : t))
                          }
                        >
                          #{t}
                        </button>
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
                        title="Xóa giao dịch (soft-delete)"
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
  );
}

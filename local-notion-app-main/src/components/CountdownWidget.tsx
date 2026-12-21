// src/components/CountdownWidget.tsx
import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Hourglass, Plus, Trash2, X } from 'lucide-react';
import { db, getTodayKey, type CountdownItem } from '../db';

const COLOR_OPTIONS: Array<{
  id: NonNullable<CountdownItem['color']>;
  label: string;
}> = [
  { id: 'coral', label: 'San hô' },
  { id: 'blue', label: 'Xanh dương' },
  { id: 'purple', label: 'Tím' },
  { id: 'mint', label: 'Xanh bạc hà' },
  { id: 'amber', label: 'Vàng ấm' },
];

function computeDaysLeft(targetDate: string): number {
  const [ty, tm, td] = targetDate.split('-').map(Number);
  if (!ty || !tm || !td) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function CountdownWidget() {
  const countdowns =
    useLiveQuery(() => db.countdowns.orderBy('targetDate').toArray()) ?? [];

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  const [category, setCategory] = useState('Kỳ thi');
  const [color, setColor] = useState<NonNullable<CountdownItem['color']>>('coral');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !targetDate) return;
    await db.countdowns.add({
      title: title.trim(),
      targetDate,
      category: category.trim() || 'Mốc quan trọng',
      color,
      updatedAt: Date.now(),
    });
    setTitle('');
    setAdding(false);
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    await db.countdowns.delete(id);
  };

  const todayKey = getTodayKey();

  return (
    <section className="dash-card countdown-section">
      <div className="dash-card-header">
        <h3>
          <Hourglass size={16} /> Đếm ngược mục tiêu &amp; Deadline
        </h3>
        <button
          type="button"
          className="cal-btn"
          onClick={() => setAdding((v) => !v)}
        >
          {adding ? <X size={13} /> : <Plus size={13} />}
          <span>{adding ? 'Đóng' : 'Thêm mốc'}</span>
        </button>
      </div>

      {adding && (
        <form className="countdown-add-form" onSubmit={handleAdd}>
          <input
            type="text"
            className="modal-input"
            placeholder="Tên kỳ thi / deadline (vd: Thi cuối kỳ Giải tích)..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            required
          />
          <input
            type="date"
            className="modal-input"
            value={targetDate}
            min={todayKey}
            onChange={(e) => setTargetDate(e.target.value)}
            required
          />
          <input
            type="text"
            className="modal-input"
            placeholder="Nhóm (Kỳ thi, Dự án...)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <select
            className="modal-input"
            value={color}
            onChange={(e) =>
              setColor(e.target.value as NonNullable<CountdownItem['color']>)
            }
          >
            {COLOR_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                Màu: {c.label}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-next-pill">
            <Plus size={13} /> Lưu
          </button>
        </form>
      )}

      {countdowns.length === 0 ? (
        <p className="muted-hint">
          Chưa có mốc đếm ngược nào. Thêm ngày thi, hạn bài tập lớn hoặc mốc dự án để nhìn rõ mỗi lần mở web.
        </p>
      ) : (
        <div className="countdown-grid">
          {countdowns.map((item) => {
            const days = computeDaysLeft(item.targetDate);
            const urgencyClass =
              days < 0 ? 'past' : days <= 3 ? 'urgent' : days <= 7 ? 'soon' : '';
            const badgeText =
              days === 0
                ? 'HÔM NAY'
                : days > 0
                ? `Còn ${days} ngày`
                : `Qua ${Math.abs(days)} ngày`;

            return (
              <div
                key={item.id}
                className={`countdown-card cd-${item.color || 'coral'} ${urgencyClass}`}
              >
                <div className="countdown-card-top">
                  <span className="countdown-cat">
                    {item.category || 'Deadline'} · {formatShortDate(item.targetDate)}
                  </span>
                  <button
                    type="button"
                    className="todo-del-btn"
                    onClick={() => void handleDelete(item.id)}
                    title="Xóa mốc đếm ngược"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="countdown-card-body">
                  <strong className="countdown-title">{item.title}</strong>
                  <span className="countdown-days-pill">{badgeText}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

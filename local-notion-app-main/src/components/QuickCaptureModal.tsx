// src/components/QuickCaptureModal.tsx
import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Zap, CheckSquare, StickyNote, X, Plus, BookHeart, FileText } from 'lucide-react';
import {
  db,
  EISENHOWER_META,
  getTodayKey,
  PRIORITY_META,
  type EisenhowerQuad,
  type TaskPriority,
} from '../db';

interface QuickCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQuickJournal?: () => void;
  onQuickNewPage?: () => void;
}

export function QuickCaptureModal({
  isOpen,
  onClose,
  onQuickJournal,
  onQuickNewPage,
}: QuickCaptureModalProps) {
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray()) ?? [];

  const [tab, setTab] = useState<'task' | 'note'>('task');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(getTodayKey());
  const [startTime, setStartTime] = useState('');
  const [durationMin, setDurationMin] = useState(30);
  const [priority, setPriority] = useState<TaskPriority>('must');
  const [eisenhower, setEisenhower] = useState<EisenhowerQuad>('q1');
  const [areaId, setAreaId] = useState<string>('');
  const [goalId, setGoalId] = useState<string>('');
  const [estimatedPomos, setEstimatedPomos] = useState(1);

  useEffect(() => {
    if (isOpen) {
      setDate(getTodayKey());
      setTitle('');
      setStartTime('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredGoals = areaId
    ? goals.filter((g) => !g.areaId || String(g.areaId) === areaId)
    : goals;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;

    if (tab === 'note') {
      await db.quickNotes.add({
        text: clean,
        createdAt: Date.now(),
      });
      setTitle('');
      onClose();
      return;
    }

    await db.tasks.add({
      title: clean,
      date: date || undefined,
      startTime: startTime || undefined,
      durationMin: Number(durationMin) || 30,
      priority,
      eisenhower,
      status: 'todo',
      areaId: areaId ? Number(areaId) : null,
      goalId: goalId ? Number(goalId) : null,
      estimatedPomos: Math.max(1, Number(estimatedPomos) || 1),
      completedPomos: 0,
      updatedAt: Date.now(),
    });
    setTitle('');
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 9950 }}
      onClick={onClose}
    >
      <div
        className="event-modal quick-capture-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Zap size={16} color="var(--accent-coral)" />
            Bắt việc &amp; Ý tưởng nhanh
            <kbd style={{ fontSize: 10.5 }}>Ctrl+Shift+K</kbd>
          </span>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="qc-tabs">
          <button
            type="button"
            className={`qc-tab ${tab === 'task' ? 'active' : ''}`}
            onClick={() => setTab('task')}
          >
            <CheckSquare size={14} /> Thêm công việc
          </button>
          <button
            type="button"
            className={`qc-tab ${tab === 'note' ? 'active' : ''}`}
            onClick={() => setTab('note')}
          >
            <StickyNote size={14} /> Ghi chú nhanh
          </button>
        </div>

        {(onQuickJournal || onQuickNewPage) && (
          <div className="qc-mobile-shortcuts">
            {onQuickJournal && (
              <button
                type="button"
                className="qc-shortcut-chip"
                onClick={() => {
                  onClose();
                  onQuickJournal();
                }}
              >
                <BookHeart size={13} /> Viết nhật ký hôm nay
              </button>
            )}
            {onQuickNewPage && (
              <button
                type="button"
                className="qc-shortcut-chip"
                onClick={() => {
                  onClose();
                  onQuickNewPage();
                }}
              >
                <FileText size={13} /> Tạo trang Docs
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="qc-form">
          <input
            type="text"
            className="modal-input qc-main-input"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              tab === 'task'
                ? 'Nhập việc cần làm rồi bấm Enter...'
                : 'Ghi nhanh ý tưởng, link, từ vựng rồi bấm Enter...'
            }
            required
          />

          {tab === 'task' && (
            <>
              <div className="qc-grid-2">
                <label className="qc-field">
                  <span>Mức ưu tiên (Must/Should/Want)</span>
                  <select
                    className="modal-input"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  >
                    {(Object.keys(PRIORITY_META) as TaskPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_META[p].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="qc-field">
                  <span>Ma trận Eisenhower</span>
                  <select
                    className="modal-input"
                    value={eisenhower}
                    onChange={(e) =>
                      setEisenhower(e.target.value as EisenhowerQuad)
                    }
                  >
                    {(Object.keys(EISENHOWER_META) as EisenhowerQuad[]).map(
                      (q) => (
                        <option key={q} value={q}>
                          {EISENHOWER_META[q].badge}
                        </option>
                      )
                    )}
                  </select>
                </label>
              </div>

              <div className="qc-grid-3">
                <label className="qc-field">
                  <span>Ngày làm (bỏ trống = Backlog)</span>
                  <input
                    type="date"
                    className="modal-input"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>

                <label className="qc-field">
                  <span>Giờ bắt đầu (Time Block)</span>
                  <input
                    type="time"
                    className="modal-input"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </label>

                <label className="qc-field">
                  <span>Thời lượng / Pomo</span>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <select
                      className="modal-input"
                      value={durationMin}
                      onChange={(e) => setDurationMin(Number(e.target.value))}
                    >
                      <option value={15}>15p</option>
                      <option value={30}>30p</option>
                      <option value={45}>45p</option>
                      <option value={60}>60p</option>
                      <option value={90}>90p</option>
                      <option value={120}>120p</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      className="modal-input"
                      style={{ width: 58 }}
                      value={estimatedPomos}
                      onChange={(e) => setEstimatedPomos(Number(e.target.value))}
                      title="Số phiên Pomodoro dự kiến"
                    />
                  </div>
                </label>
              </div>

              <div className="qc-grid-2">
                <label className="qc-field">
                  <span>Mảng cuộc sống (Life Area)</span>
                  <select
                    className="modal-input"
                    value={areaId}
                    onChange={(e) => {
                      setAreaId(e.target.value);
                      setGoalId('');
                    }}
                  >
                    <option value="">-- Không gắn mảng --</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.icon} {a.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="qc-field">
                  <span>Gắn vào Mục tiêu (Goal)</span>
                  <select
                    className="modal-input"
                    value={goalId}
                    onChange={(e) => setGoalId(e.target.value)}
                  >
                    <option value="">-- Không gắn mục tiêu --</option>
                    {filteredGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        🎯 {g.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}

          <div className="modal-actions">
            <button type="button" className="cal-btn" onClick={onClose}>
              Hủy (Esc)
            </button>
            <button type="submit" className="btn-next-pill">
              <Plus size={14} /> Lưu ngay
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Calendar as CalIcon,
  Tag,
  Trash2,
  AlignLeft,
  CheckSquare,
  Hourglass,
  Play,
  Check,
} from 'lucide-react';
import {
  db,
  formatDateToKey,
  MOOD_META,
  type CalendarEvent,
  type CountdownItem,
  type TaskItem,
  type TodoItem,
} from '../db';
import { useFocus } from '../contexts/FocusContext';
import { useIsMobile } from '../hooks/useIsMobile';

type CalViewMode = 'month' | 'week' | 'day';

const PRESET_TAGS = ['Học tập', 'Deadline', 'Thi cử', 'Code', 'Cá nhân', 'CLB'];

const TAG_PALETTE = [
  { bg: 'rgba(35, 131, 226, 0.2)', text: '#529cca' },
  { bg: 'rgba(224, 62, 62, 0.2)', text: '#ff7369' },
  { bg: 'rgba(15, 123, 108, 0.22)', text: '#4dab9a' },
  { bg: 'rgba(217, 115, 13, 0.22)', text: '#ffa344' },
  { bg: 'rgba(105, 64, 165, 0.25)', text: '#9a6dd7' },
  { bg: 'rgba(173, 26, 114, 0.22)', text: '#e255a1' },
];

function getTagStyle(tag: string) {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = tag.charCodeAt(i) + ((hash << 5) - hash);
  }
  const color = TAG_PALETTE[Math.abs(hash) % TAG_PALETTE.length];
  return { backgroundColor: color.bg, color: color.text };
}

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00 -> 23:00

function formatDateKey(year: number, month: number, day: number) {
  const m = String(month + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function CalendarView() {
  const { startTaskFocus } = useFocus();
  const isMobile = useIsMobile();
  const events = useLiveQuery(() => db.events.toArray()) ?? [];
  const journals = useLiveQuery(() => db.journals.toArray()) ?? [];
  const countdowns = useLiveQuery(() => db.countdowns.toArray()) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray()) ?? [];
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];

  const areaMap = useMemo(() => {
    const m = new Map<number, (typeof areas)[number]>();
    areas.forEach((a) => a.id && m.set(a.id, a));
    return m;
  }, [areas]);

  const moodByDate = useMemo(() => {
    const map: Record<string, string> = {};
    for (const j of journals) {
      map[j.date] = MOOD_META[j.mood]?.emoji || '';
    }
    return map;
  }, [journals]);

  const countdownsByDate = useMemo(() => {
    const map: Record<string, CountdownItem[]> = {};
    for (const cd of countdowns) {
      if (!map[cd.targetDate]) map[cd.targetDate] = [];
      map[cd.targetDate].push(cd);
    }
    return map;
  }, [countdowns]);

  const tasksByDate = useMemo(() => {
    const map: Record<string, TaskItem[]> = {};
    for (const t of tasks) {
      if (!t.date) continue;
      if (!map[t.date]) map[t.date] = [];
      map[t.date].push(t);
    }
    return map;
  }, [tasks]);

  const today = new Date();
  const [viewMode, setViewMode] = useState<CalViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [dragTargetKey, setDragTargetKey] = useState<string | null>(null);
  const [mobileAgendaDate, setMobileAgendaDate] = useState<string>(() => formatDateToKey(new Date()));

  // State Modal sự kiện
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [note, setNote] = useState('');
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [todoInput, setTodoInput] = useState('');

  const currentYear = anchorDate.getFullYear();
  const currentMonth = anchorDate.getMonth();
  const anchorKey = formatDateToKey(anchorDate);
  const todayKey = formatDateKey(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const totalDays = lastDayOfMonth.getDate();

    const cells: { dateKey: string; dayNumber: number; isCurrentMonth: boolean }[] = [];

    const prevMonthLastDay = new Date(currentYear, currentMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const prevM = currentMonth === 0 ? 11 : currentMonth - 1;
      const prevY = currentMonth === 0 ? currentYear - 1 : currentYear;
      cells.push({
        dateKey: formatDateKey(prevY, prevM, d),
        dayNumber: d,
        isCurrentMonth: false,
      });
    }

    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        dateKey: formatDateKey(currentYear, currentMonth, d),
        dayNumber: d,
        isCurrentMonth: true,
      });
    }

    const remaining = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const nextM = currentMonth === 11 ? 0 : currentMonth + 1;
      const nextY = currentMonth === 11 ? currentYear + 1 : currentYear;
      cells.push({
        dateKey: formatDateKey(nextY, nextM, d),
        dayNumber: d,
        isCurrentMonth: false,
      });
    }

    return cells;
  }, [currentYear, currentMonth]);

  // 7 ngày trong tuần của anchorDate (T2 -> CN)
  const weekDays = useMemo(() => {
    const dow = anchorDate.getDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      anchorDate.getDate() + diffToMon
    );
    return WEEKDAYS.map((label, idx) => {
      const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + idx);
      return {
        label,
        date: d,
        dateKey: formatDateToKey(d),
        dayNum: d.getDate(),
        monthNum: d.getMonth() + 1,
      };
    });
  }, [anchorDate]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const ev of events) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [events]);

  const openCreateModal = (dateKey: string) => {
    setEditingId(null);
    setSelectedDate(dateKey);
    setTitle('');
    setTags([]);
    setTagInput('');
    setNote('');
    setTodos([]);
    setTodoInput('');
    setModalOpen(true);
  };

  const openEditModal = (e: React.MouseEvent, ev: CalendarEvent) => {
    e.stopPropagation();
    setEditingId(ev.id ?? null);
    setSelectedDate(ev.date);
    setTitle(ev.title);
    setTags(ev.tags || []);
    setTagInput('');
    setNote(ev.note || '');
    setTodos(ev.todos || []);
    setTodoInput('');
    setModalOpen(true);
  };

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      e.preventDefault();
      const newTag = tagInput.trim();
      if (!tags.includes(newTag)) {
        setTags((prev) => [...prev, newTag]);
      }
      setTagInput('');
    }
  };

  const addTodo = () => {
    if (!todoInput.trim()) return;
    setTodos((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: todoInput.trim(),
        done: false,
      },
    ]);
    setTodoInput('');
  };

  const handleTodoKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTodo();
    }
  };

  const toggleTodo = (id: string) => {
    setTodos((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const removeTodo = (id: string) => {
    setTodos((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !title.trim()) return;

    const finalTags =
      tagInput.trim() && !tags.includes(tagInput.trim())
        ? [...tags, tagInput.trim()]
        : tags;

    const finalTodos = todoInput.trim()
      ? [
          ...todos,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            text: todoInput.trim(),
            done: false,
          },
        ]
      : todos;

    if (editingId !== null) {
      await db.events.update(editingId, {
        date: selectedDate,
        title: title.trim(),
        tags: finalTags,
        note: note.trim(),
        todos: finalTodos,
      });
    } else {
      await db.events.add({
        date: selectedDate,
        title: title.trim(),
        tags: finalTags,
        note: note.trim(),
        todos: finalTodos,
      });
    }
    setModalOpen(false);
  };

  const handleDelete = async () => {
    if (editingId !== null) {
      await db.events.delete(editingId);
      setModalOpen(false);
    }
  };

  const goPrev = () => {
    setAnchorDate((prev) => {
      if (viewMode === 'month') {
        return new Date(prev.getFullYear(), prev.getMonth() - 1, 1);
      }
      if (viewMode === 'week') {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 1);
    });
  };

  const goNext = () => {
    setAnchorDate((prev) => {
      if (viewMode === 'month') {
        return new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
      }
      if (viewMode === 'week') {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1);
    });
  };

  const goToday = () => setAnchorDate(new Date());

  const toggleTaskDone = async (task: TaskItem) => {
    if (!task.id) return;
    await db.tasks.update(task.id, {
      status: task.status === 'done' ? 'todo' : 'done',
      updatedAt: Date.now(),
    });
  };

  const handleTaskDropOnSlot = async (
    e: React.DragEvent,
    dateKey: string,
    hourStr?: string
  ) => {
    e.preventDefault();
    setDragTargetKey(null);
    const taskId = Number(e.dataTransfer.getData('text/task-id'));
    if (!taskId) return;
    await db.tasks.update(taskId, {
      date: dateKey,
      startTime: hourStr,
      updatedAt: Date.now(),
    });
  };

  const completedCount = todos.filter((t) => t.done).length;

  const headerTitle =
    viewMode === 'month'
      ? `Tháng ${currentMonth + 1}, ${currentYear}`
      : viewMode === 'week'
      ? `Tuần ${weekDays[0].dayNum}/${weekDays[0].monthNum} – ${weekDays[6].dayNum}/${weekDays[6].monthNum}/${currentYear}`
      : anchorDate.toLocaleDateString('vi-VN', {
          weekday: 'long',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });

  return (
    <div className="calendar-wrapper">
      <div className="calendar-header" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="calendar-title-group">
          <CalIcon size={22} />
          <h1>{headerTitle}</h1>
        </div>

        <div className="calendar-controls" style={{ flexWrap: 'wrap' }}>
          <div className="cal-mode-switch">
            {(
              [
                ['month', 'Tháng'],
                ['week', 'Tuần'],
                ['day', 'Ngày'],
              ] as Array<[CalViewMode, string]>
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={`cal-mode-btn ${viewMode === m ? 'active' : ''}`}
                onClick={() => setViewMode(m)}
              >
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="cal-btn" onClick={goToday}>
            Hôm nay
          </button>
          <button type="button" className="cal-btn" onClick={goPrev} title="Trước">
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="cal-btn" onClick={goNext} title="Sau">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* ==================== CHẾ ĐỘ THÁNG ==================== */}
      {viewMode === 'month' && isMobile && (
        <div className="mobile-cal-month-wrap">
          <div className="mobile-cal-grid">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
              <div key={w} className="mobile-cal-weekday">
                {w}
              </div>
            ))}
            {calendarDays.map((cell) => {
              const hasEvent = (eventsByDate[cell.dateKey] || []).length > 0;
              const hasCountdown = (countdownsByDate[cell.dateKey] || []).length > 0;
              const hasTask = (tasksByDate[cell.dateKey] || []).length > 0;
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === mobileAgendaDate;
              return (
                <button
                  key={`mc-${cell.dateKey}`}
                  type="button"
                  className={`mobile-cal-cell ${
                    !cell.isCurrentMonth ? 'other-month' : ''
                  } ${isToday ? 'is-today' : ''} ${
                    isSelected ? 'is-selected' : ''
                  }`}
                  onClick={() => setMobileAgendaDate(cell.dateKey)}
                >
                  <span className="mobile-cal-num">{cell.dayNumber}</span>
                  <span className="mobile-cal-dots">
                    {hasCountdown && <i className="dot-coral" />}
                    {hasTask && <i className="dot-blue" />}
                    {hasEvent && <i className="dot-amber" />}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Danh sách chi tiết ngày đang chọn (kiểu Apple Calendar / TickTick) */}
          <div className="mobile-cal-agenda">
            <div className="mobile-cal-agenda-header">
              <div>
                <strong>Ngày {mobileAgendaDate}</strong>
                {moodByDate[mobileAgendaDate] && (
                  <span style={{ marginLeft: 6 }}>
                    {moodByDate[mobileAgendaDate]}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn-next-pill"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => openCreateModal(mobileAgendaDate)}
              >
                <Plus size={13} /> Thêm sự kiện
              </button>
            </div>

            {(countdownsByDate[mobileAgendaDate] || []).map((cd) => (
              <div key={`macd-${cd.id}`} className="mobile-agenda-card countdown">
                <Hourglass size={14} color="#c2410c" />
                <strong>{cd.title}</strong>
              </div>
            ))}

            {(tasksByDate[mobileAgendaDate] || []).map((t) => (
              <div
                key={`mat-${t.id}`}
                className={`mobile-agenda-card task ${
                  t.status === 'done' ? 'done' : ''
                }`}
              >
                <button
                  type="button"
                  className={`habit-check-btn ${
                    t.status === 'done' ? 'checked' : ''
                  }`}
                  onClick={() => void toggleTaskDone(t)}
                >
                  {t.status === 'done' && <Check size={12} />}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className={t.status === 'done' ? 'todo-done' : ''}>
                    <strong>{t.title}</strong>
                  </div>
                  <div className="muted-hint" style={{ fontSize: 11.5 }}>
                    {t.startTime ? `Khung ${t.startTime} · ` : ''}
                    {t.durationMin || 30} phút
                  </div>
                </div>
                {t.status !== 'done' && (
                  <button
                    type="button"
                    className="plan-focus-btn"
                    onClick={() =>
                      startTaskFocus(t.title, {
                        taskId: t.id,
                        areaId: t.areaId,
                        goalId: t.goalId,
                      })
                    }
                  >
                    <Play size={11} /> Focus
                  </button>
                )}
              </div>
            ))}

            {(eventsByDate[mobileAgendaDate] || []).map((ev) => {
              const evTodos = ev.todos || [];
              const doneCnt = evTodos.filter((x) => x.done).length;
              return (
                <div
                  key={`maev-${ev.id}`}
                  className="mobile-agenda-card event"
                  onClick={(e) => openEditModal(e, ev)}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>📅 {ev.title}</strong>
                    {ev.tags && ev.tags.length > 0 && (
                      <div className="notion-card-tags" style={{ marginTop: 4 }}>
                        {ev.tags.map((tag) => (
                          <span
                            key={tag}
                            className="notion-tag"
                            style={getTagStyle(tag)}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {evTodos.length > 0 && (
                    <span className="card-todo-badge">
                      <CheckSquare size={11} /> {doneCnt}/{evTodos.length}
                    </span>
                  )}
                </div>
              );
            })}

            {(countdownsByDate[mobileAgendaDate] || []).length === 0 &&
              (tasksByDate[mobileAgendaDate] || []).length === 0 &&
              (eventsByDate[mobileAgendaDate] || []).length === 0 && (
                <p className="muted-hint" style={{ fontSize: 13, padding: '10px 2px' }}>
                  Chưa có lịch trình, công việc hay mốc đếm ngược nào trong ngày này.
                </p>
              )}
          </div>
        </div>
      )}

      {viewMode === 'month' && !isMobile && (
        <div className="calendar-grid">
          {WEEKDAYS.map((day) => (
            <div key={day} className="calendar-weekday">
              {day}
            </div>
          ))}

          {calendarDays.map((cell) => {
            const dayEvents = eventsByDate[cell.dateKey] || [];
            const dayCountdowns = countdownsByDate[cell.dateKey] || [];
            const dayTasks = tasksByDate[cell.dateKey] || [];
            const isToday = cell.dateKey === todayKey;

            return (
              <div
                key={cell.dateKey}
                className={`calendar-cell ${
                  !cell.isCurrentMonth ? 'other-month' : ''
                }`}
                onClick={() => openCreateModal(cell.dateKey)}
              >
                <div className="cell-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className={`day-number ${isToday ? 'today-badge' : ''}`}>
                      {cell.dayNumber}
                    </span>
                    {moodByDate[cell.dateKey] && (
                      <span
                        className="cal-mood-emoji"
                        title="Tâm trạng trong nhật ký"
                      >
                        {moodByDate[cell.dateKey]}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="add-event-hint"
                    title="Thêm sự kiện mới"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCreateModal(cell.dateKey);
                    }}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                <div className="cell-events">
                  {dayCountdowns.map((cd) => (
                    <div
                      key={`cd-${cd.id}`}
                      className="cal-countdown-chip"
                      onClick={(e) => e.stopPropagation()}
                      title={`Mốc đếm ngược: ${cd.title}`}
                    >
                      <Hourglass size={10} /> {cd.title}
                    </div>
                  ))}

                  {dayTasks.map((t) => (
                    <div
                      key={`task-${t.id}`}
                      className={`cal-task-mini ${
                        t.status === 'done' ? 'done' : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleTaskDone(t);
                      }}
                      title="Bấm để đánh dấu hoàn thành"
                    >
                      <span>{t.startTime ? `${t.startTime} ` : '• '}</span>
                      <span>{t.title}</span>
                    </div>
                  ))}

                  {dayEvents.map((ev) => {
                    const evTodos = ev.todos || [];
                    const doneCount = evTodos.filter((t) => t.done).length;
                    const allDone =
                      evTodos.length > 0 && doneCount === evTodos.length;

                    return (
                      <div
                        key={ev.id}
                        className="notion-event-card"
                        onClick={(e) => openEditModal(e, ev)}
                      >
                        <div className="notion-card-title">{ev.title}</div>

                        {ev.tags && ev.tags.length > 0 && (
                          <div className="notion-card-tags">
                            {ev.tags.map((t) => (
                              <span
                                key={t}
                                className="notion-tag"
                                style={getTagStyle(t)}
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}

                        {evTodos.length > 0 && (
                          <div
                            className={`card-todo-badge ${
                              allDone ? 'all-done' : ''
                            }`}
                          >
                            <CheckSquare size={11} />
                            <span>
                              {doneCount}/{evTodos.length}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== CHẾ ĐỘ TUẦN (7 NGÀY + KÉO THẢ TIME BLOCK) ==================== */}
      {viewMode === 'week' && (
        <div className="cal-week-wrap">
          <div className="cal-week-grid">
            <div className="cal-week-corner">Giờ</div>
            {weekDays.map((wd) => (
              <div
                key={wd.dateKey}
                className={`cal-week-day-head ${
                  wd.dateKey === todayKey ? 'is-today' : ''
                }`}
                onClick={() => {
                  setAnchorDate(wd.date);
                  setViewMode('day');
                }}
                title="Bấm để mở lịch chi tiết ngày này"
              >
                <span>{wd.label}</span>
                <strong>
                  {wd.dayNum}/{wd.monthNum} {moodByDate[wd.dateKey] || ''}
                </strong>
              </div>
            ))}

            {/* Hàng Cả ngày: Countdown + Sự kiện + Task chưa gắn giờ */}
            <div className="cal-week-time-cell">Cả ngày</div>
            {weekDays.map((wd) => {
              const slotId = `allday-${wd.dateKey}`;
              const dayEvents = eventsByDate[wd.dateKey] || [];
              const dayCountdowns = countdownsByDate[wd.dateKey] || [];
              const unTimedTasks = (tasksByDate[wd.dateKey] || []).filter(
                (t) => !t.startTime
              );
              return (
                <div
                  key={slotId}
                  className={`cal-week-cell allday ${
                    dragTargetKey === slotId ? 'drag-over' : ''
                  }`}
                  onClick={() => openCreateModal(wd.dateKey)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTargetKey(slotId);
                  }}
                  onDragLeave={() => setDragTargetKey(null)}
                  onDrop={(e) => void handleTaskDropOnSlot(e, wd.dateKey, undefined)}
                >
                  {dayCountdowns.map((cd) => (
                    <div key={`wcd-${cd.id}`} className="cal-countdown-chip">
                      <Hourglass size={10} /> {cd.title}
                    </div>
                  ))}
                  {dayEvents.map((ev) => (
                    <div
                      key={`wev-${ev.id}`}
                      className="notion-event-card"
                      onClick={(e) => openEditModal(e, ev)}
                    >
                      <div className="notion-card-title">{ev.title}</div>
                    </div>
                  ))}
                  {unTimedTasks.map((t) => (
                    <div
                      key={`wt-${t.id}`}
                      draggable
                      onDragStart={(e) => {
                        if (t.id) e.dataTransfer.setData('text/task-id', String(t.id));
                      }}
                      className={`cal-task-mini ${
                        t.status === 'done' ? 'done' : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleTaskDone(t);
                      }}
                    >
                      • {t.title}
                    </div>
                  ))}
                </div>
              );
            })}

            {/* Các khung giờ 06:00 -> 23:00 */}
            {HOURS.map((hour) => {
              const hourStr = `${String(hour).padStart(2, '0')}:00`;
              return (
                <React.Fragment key={`row-${hour}`}>
                  <div className="cal-week-time-cell">
                    {hourStr}
                  </div>
                  {weekDays.map((wd) => {
                    const slotId = `${wd.dateKey}-${hourStr}`;
                    const slotTasks = (tasksByDate[wd.dateKey] || []).filter((t) =>
                      (t.startTime || '').startsWith(
                        `${String(hour).padStart(2, '0')}:`
                      )
                    );
                    return (
                      <div
                        key={slotId}
                        className={`cal-week-cell ${
                          dragTargetKey === slotId ? 'drag-over' : ''
                        }`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragTargetKey(slotId);
                        }}
                        onDragLeave={() => setDragTargetKey(null)}
                        onDrop={(e) =>
                          void handleTaskDropOnSlot(e, wd.dateKey, hourStr)
                        }
                      >
                        {slotTasks.map((t) => {
                          const area = t.areaId ? areaMap.get(t.areaId) : null;
                          return (
                            <div
                              key={`wbt-${t.id}`}
                              draggable
                              onDragStart={(e) => {
                                if (t.id) {
                                  e.dataTransfer.setData(
                                    'text/task-id',
                                    String(t.id)
                                  );
                                }
                              }}
                              className={`cal-week-task-block ${
                                t.status === 'done' ? 'done' : ''
                              }`}
                              style={{
                                borderLeftColor:
                                  area?.color || 'var(--accent-coral)',
                              }}
                              onClick={() => void toggleTaskDone(t)}
                              title="Kéo thả để đổi ngày/giờ, bấm để đánh dấu xong"
                            >
                              <span>{t.title}</span>
                              <small>{t.durationMin || 30}p</small>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== CHẾ ĐỘ NGÀY (TIMELINE CHI TIẾT) ==================== */}
      {viewMode === 'day' && (
        <div className="cal-day-view">
          <div className="cal-day-summary-row">
            <button
              type="button"
              className="cal-btn primary"
              onClick={() => openCreateModal(anchorKey)}
            >
              <Plus size={14} /> Thêm sự kiện ngày này
            </button>
            {(countdownsByDate[anchorKey] || []).map((cd) => (
              <span key={`dcd-${cd.id}`} className="cal-countdown-chip">
                <Hourglass size={11} /> {cd.title}
              </span>
            ))}
            {(eventsByDate[anchorKey] || []).map((ev) => (
              <button
                key={`dev-${ev.id}`}
                type="button"
                className="cal-btn"
                onClick={(e) => openEditModal(e, ev)}
              >
                📅 {ev.title}
              </button>
            ))}
          </div>

          <div className="tb-hours-list">
            {HOURS.map((hour) => {
              const hourStr = `${String(hour).padStart(2, '0')}:00`;
              const slotId = `day-${hourStr}`;
              const slotTasks = (tasksByDate[anchorKey] || []).filter((t) =>
                (t.startTime || '').startsWith(`${String(hour).padStart(2, '0')}:`)
              );
              return (
                <div
                  key={slotId}
                  className={`tb-hour-row ${
                    dragTargetKey === slotId ? 'drag-over' : ''
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTargetKey(slotId);
                  }}
                  onDragLeave={() => setDragTargetKey(null)}
                  onDrop={(e) => void handleTaskDropOnSlot(e, anchorKey, hourStr)}
                >
                  <div className="tb-hour-label">{hourStr}</div>
                  <div className="tb-hour-slot">
                    {slotTasks.map((t) => {
                      const area = t.areaId ? areaMap.get(t.areaId) : null;
                      return (
                        <div
                          key={`dt-${t.id}`}
                          draggable
                          onDragStart={(e) => {
                            if (t.id) {
                              e.dataTransfer.setData('text/task-id', String(t.id));
                            }
                          }}
                          className={`tb-scheduled-block ${
                            t.status === 'done' ? 'is-done' : ''
                          }`}
                          style={{
                            borderLeftColor: area?.color || 'var(--accent-coral)',
                          }}
                        >
                          <div className="tb-block-left">
                            <button
                              type="button"
                              className={`habit-check-btn ${
                                t.status === 'done' ? 'checked' : ''
                              }`}
                              onClick={() => void toggleTaskDone(t)}
                            >
                              {t.status === 'done' && <Check size={12} />}
                            </button>
                            <div>
                              <strong
                                className={t.status === 'done' ? 'todo-done' : ''}
                              >
                                {t.title}
                              </strong>
                              <div className="tb-block-sub">
                                <span>{t.startTime}</span>
                                <span>· {t.durationMin || 30} phút</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="plan-focus-btn"
                            onClick={() =>
                              startTaskFocus(t.title, {
                                taskId: t.id,
                                areaId: t.areaId,
                                goalId: t.goalId,
                              })
                            }
                          >
                            <Play size={11} /> Focus
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal tạo / sửa sự kiện */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <form
            className="event-modal notion-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSave}
          >
            <div className="modal-header">
              <span className="modal-date-badge">{selectedDate}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {editingId !== null && (
                  <button
                    type="button"
                    className="icon-btn delete-btn"
                    onClick={handleDelete}
                    title="Xóa sự kiện"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setModalOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <input
              type="text"
              autoFocus
              className="notion-modal-title-input"
              placeholder="Tên sự kiện / lịch trình..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />

            <div className="notion-prop-row">
              <div className="notion-prop-label">
                <Tag size={14} /> Nhãn (Tags)
              </div>
              <div className="notion-prop-content">
                <div className="selected-tags-box">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="notion-tag editable"
                      style={getTagStyle(t)}
                    >
                      {t}
                      <button type="button" onClick={() => toggleTag(t)}>
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    className="inline-tag-input"
                    placeholder="Gõ tag mới + Enter..."
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                  />
                </div>
                <div className="preset-tags-row">
                  {PRESET_TAGS.filter((t) => !tags.includes(t)).map((t) => (
                    <button
                      type="button"
                      key={t}
                      className="notion-tag preset"
                      style={getTagStyle(t)}
                      onClick={() => toggleTag(t)}
                    >
                      + {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="notion-prop-row">
              <div className="notion-prop-label">
                <CheckSquare size={14} /> Danh sách việc cần làm
                {todos.length > 0 && (
                  <span className="todo-counter">
                    ({completedCount}/{todos.length})
                  </span>
                )}
              </div>
              <div className="todo-list-box">
                {todos.map((item) => (
                  <div key={item.id} className="todo-item-row">
                    <label className="todo-label">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => toggleTodo(item.id)}
                      />
                      <span className={item.done ? 'todo-done' : ''}>
                        {item.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      className="todo-del-btn"
                      onClick={() => removeTodo(item.id)}
                      title="Xóa đầu việc"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}

                <div className="todo-add-row">
                  <input
                    type="text"
                    className="todo-add-input"
                    placeholder="+ Thêm việc cần làm (Enter)..."
                    value={todoInput}
                    onChange={(e) => setTodoInput(e.target.value)}
                    onKeyDown={handleTodoKeyDown}
                  />
                  <button
                    type="button"
                    className="cal-btn todo-add-btn"
                    onClick={addTodo}
                  >
                    Thêm
                  </button>
                </div>
              </div>
            </div>

            <div className="notion-prop-row">
              <div className="notion-prop-label">
                <AlignLeft size={14} /> Ghi chú
              </div>
              <textarea
                className="notion-note-input"
                rows={2}
                placeholder="Thêm mô tả chi tiết, link tài liệu..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="cal-btn"
                onClick={() => setModalOpen(false)}
              >
                Hủy
              </button>
              <button type="submit" className="cal-btn primary">
                {editingId !== null ? 'Cập nhật' : 'Tạo sự kiện'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

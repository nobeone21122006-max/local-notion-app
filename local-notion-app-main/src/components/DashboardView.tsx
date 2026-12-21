import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookHeart,
  CheckSquare,
  Flame,
  StickyNote,
  Plus,
  X,
  ArrowRight,
  Check,
  CalendarDays,
  Target,
  FileText,
  GraduationCap,
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Play,
  Timer,
  Users,
  Cake,
  BarChart3,
  Palette,
  Star,
  RefreshCw,
} from 'lucide-react';
import {
  db,
  getTodayKey,
  MOOD_META,
  PRIORITY_META,
  type CalendarEvent,
  type Habit,
  type TaskItem,
  type TaskPriority,
} from '../db';
import { calculateStreak } from './PlannerView';
import { CountdownWidget } from './CountdownWidget';
import { useFocus } from '../contexts/FocusContext';
import { daysSinceLastContact, daysUntilNextBirthday } from './CrmView';
import { WikiLinksBar } from './WikiLinksBar';
import { getRuleCategoryMeta } from './ProfileIdentityTab';
import type { LinkTarget } from '../utils/backlinks';

interface DashboardProps {
  onNavigate: (view: 'tasks' | 'journal' | 'planner' | 'calendar' | 'crm' | 'whiteboard' | 'insights' | 'profile' | 'guide') => void;
  onCreatePage?: () => void;
  onJumpTarget?: (target: LinkTarget) => void;
  onCreatePageFromLink?: (title: string) => void;
}

interface TodayPlanItem {
  id: string;
  category: string;
  title: string;
  meta: string;
  done: boolean;
  iconType: 'habit' | 'event' | 'task';
  priority?: TaskPriority;
  focusMeta?: { taskId?: number; areaId?: number | null; goalId?: number | null };
  onToggle: () => void;
}

const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DashboardView({ onNavigate, onCreatePage, onJumpTarget, onCreatePageFromLink }: DashboardProps) {
  const todayKey = getTodayKey();
  const { startTaskFocus } = useFocus();
  const [quickText, setQuickText] = useState('');
  const [displayName, setDisplayName] = useState<string>(
    () => localStorage.getItem('local_notion_display_name') || 'Bạn'
  );
  const [editingName, setEditingName] = useState(false);

  const todayJournal = useLiveQuery(
    () => db.journals.where('date').equals(todayKey).first(),
    [todayKey]
  );
  const allJournals = useLiveQuery(() => db.journals.toArray()) ?? [];
  const todayEvents =
    useLiveQuery(
      () => db.events.where('date').equals(todayKey).toArray(),
      [todayKey]
    ) ?? [];
  const allEventsCount = useLiveQuery(() => db.events.count()) ?? 0;
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const people = useLiveQuery(() => db.people.toArray()) ?? [];
  const userProfile = useLiveQuery(() => db.userProfile.get('main'));
  const [ruleIdx, setRuleIdx] = useState(0);
  const todayTasks =
    useLiveQuery(
      () => db.tasks.where('date').equals(todayKey).toArray(),
      [todayKey]
    ) ?? [];
  const allPendingTasksCount =
    useLiveQuery(() => db.tasks.where('status').notEqual('done').count()) ?? 0;
  const goals =
    useLiveQuery(() => db.goals.orderBy('updatedAt').reverse().toArray()) ?? [];
  const pagesCount = useLiveQuery(() => db.pages.count()) ?? 0;
  const coursesCount = useLiveQuery(() => db.courses.count()) ?? 0;
  const todayFocusSessions =
    useLiveQuery(() => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      return db.focusSessions
        .where('startedAt')
        .aboveOrEqual(startOfDay.getTime())
        .toArray();
    }, [todayKey]) ?? [];
  const todayFocusMinutes = Math.round(
    todayFocusSessions.reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
  );

  const quickNotes =
    useLiveQuery(() =>
      db.quickNotes.orderBy('createdAt').reverse().toArray()
    ) ?? [];

  const now = new Date();
  const monthLabel = `Tháng ${now.getMonth() + 1}`;
  const dayNum = now.getDate();
  const weekdayLabel = now.toLocaleDateString('vi-VN', { weekday: 'long' });

  // Tổng hợp ngày có hoạt động (thói quen hoặc nhật ký) để tính chuỗi và thanh 7 ngày trong tuần
  const activeDateSet = useMemo(() => {
    const set = new Set<string>();
    habits.forEach((h) => (h.completedDates || []).forEach((d) => set.add(d)));
    allJournals.forEach((j) => set.add(j.date));
    return set;
  }, [habits, allJournals]);

  const overallStreak = useMemo(
    () => calculateStreak(Array.from(activeDateSet)),
    [activeDateSet]
  );

  const weekDays = useMemo(() => {
    const ref = new Date();
    const dow = ref.getDay(); // 0 = CN, 1 = T2 ...
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMon);

    return WEEKDAY_SHORT.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const key = formatDateKey(d);
      return {
        label,
        key,
        isToday: key === todayKey,
        isFuture: key > todayKey,
        isDone: activeDateSet.has(key),
      };
    });
  }, [activeDateSet, todayKey]);

  const weekDoneCount = weekDays.filter((d) => d.isDone).length;

  const toggleEventTodo = async (ev: CalendarEvent, todoId: string) => {
    if (!ev.id || !ev.todos) return;
    await db.events.update(ev.id, {
      todos: ev.todos.map((t) =>
        t.id === todoId ? { ...t, done: !t.done } : t
      ),
    });
  };

  const toggleTaskToday = async (task: TaskItem) => {
    if (!task.id) return;
    await db.tasks.update(task.id, {
      status: task.status === 'done' ? 'todo' : 'done',
      updatedAt: Date.now(),
    });
  };

  const toggleHabitToday = async (habit: Habit) => {
    if (!habit.id) return;
    const dates = Array.isArray(habit.completedDates) ? habit.completedDates : [];
    const exists = dates.includes(todayKey);
    const updated = exists
      ? dates.filter((d) => d !== todayKey)
      : [...dates, todayKey];
    await db.habits.update(habit.id, { completedDates: updated });
  };

  const addQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    await db.quickNotes.add({
      text: quickText.trim(),
      createdAt: Date.now(),
    });
    setQuickText('');
  };

  const deleteQuickNote = async (id?: number) => {
    if (id) await db.quickNotes.delete(id);
  };

  const saveDisplayName = (val: string) => {
    const clean = val.trim() || 'Bạn';
    setDisplayName(clean);
    localStorage.setItem('local_notion_display_name', clean);
    window.dispatchEvent(new Event('local-notion-name-updated'));
    setEditingName(false);
  };

  const buildHabits = useMemo(
    () => habits.filter((h) => (h.type || 'build') === 'build'),
    [habits]
  );
  const doneHabitsCount = buildHabits.filter((h) =>
    (h.completedDates || []).includes(todayKey)
  ).length;

  // Gộp Công việc hôm nay (Must/Should/Want), Lịch hôm nay và Thói quen vào "Kế hoạch hôm nay"
  const pinnedRules = useMemo(
    () => (userProfile?.rules || []).filter((r) => r.pinned),
    [userProfile]
  );
  const currentPinnedRule =
    pinnedRules.length > 0 ? pinnedRules[ruleIdx % pinnedRules.length] : null;

  // Nhắc nhanh từ Personal CRM (sinh nhật trong 7 ngày hoặc quá hạn hỏi thăm)
  const crmHighlights = useMemo(() => {
    const birthdays = people
      .map((p) => ({ name: p.name, days: daysUntilNextBirthday(p.birthday) }))
      .filter((x): x is { name: string; days: number } => x.days !== null && x.days <= 7)
      .sort((a, b) => a.days - b.days);
    const overdue = people.filter((p) => {
      if (!p.remindEveryDays || p.remindEveryDays <= 0) return false;
      const since = daysSinceLastContact(p.lastContactAt);
      return since === null || since >= p.remindEveryDays;
    });
    return { birthdays, overdue };
  }, [people]);

  const todayPlanItems = useMemo<TodayPlanItem[]>(() => {
    const list: TodayPlanItem[] = [];
    const pOrder: Record<TaskPriority, number> = { must: 0, should: 1, want: 2 };

    const sortedTasks = [...todayTasks].sort((a, b) => {
      if ((a.status === 'done') !== (b.status === 'done')) {
        return a.status === 'done' ? 1 : -1;
      }
      return (pOrder[a.priority] ?? 1) - (pOrder[b.priority] ?? 1);
    });

    sortedTasks.forEach((t) => {
      list.push({
        id: `task-${t.id}`,
        category: t.startTime ? `Khung ${t.startTime} · ${t.durationMin || 30}p` : 'Công việc hôm nay',
        title: t.title,
        meta: t.completedPomos ? `🍅 ${t.completedPomos}/${t.estimatedPomos || 1}` : `${t.durationMin || 30}p`,
        done: t.status === 'done',
        iconType: 'task',
        priority: t.priority,
        focusMeta: { taskId: t.id, areaId: t.areaId, goalId: t.goalId },
        onToggle: () => toggleTaskToday(t),
      });
    });

    todayEvents.forEach((ev) => {
      if (ev.todos && ev.todos.length > 0) {
        ev.todos.forEach((t) => {
          list.push({
            id: `ev-${ev.id}-todo-${t.id}`,
            category: ev.title,
            title: t.text,
            meta: 'Lịch hôm nay',
            done: t.done,
            iconType: 'event',
            onToggle: () => toggleEventTodo(ev, t.id),
          });
        });
      } else {
        list.push({
          id: `ev-${ev.id}`,
          category: ev.tags?.[0] || 'Sự kiện lịch',
          title: ev.title,
          meta: 'Mở bảng lịch',
          done: false,
          iconType: 'event',
          onToggle: () => onNavigate('calendar'),
        });
      }
    });

    buildHabits.forEach((h) => {
      const done = (h.completedDates || []).includes(todayKey);
      const streak = calculateStreak(h.completedDates || []);
      list.push({
        id: `habit-${h.id}`,
        category: h.category || 'Thói quen',
        title: h.name,
        meta: `Chuỗi ${streak} ngày`,
        done,
        iconType: 'habit',
        focusMeta: { areaId: h.areaId, goalId: h.goalId },
        onToggle: () => toggleHabitToday(h),
      });
    });

    return list;
  }, [todayTasks, todayEvents, buildHabits, todayKey]);

  const completedPlanCount = todayPlanItems.filter((i) => i.done).length;
  const firstPendingIndex = todayPlanItems.findIndex((i) => !i.done);

  // Tiến độ lộ trình mục tiêu
  const overallGoalPercent = useMemo(() => {
    if (goals.length > 0) {
      const totalPct = goals.reduce((acc, g) => {
        const pct = g.targetValue > 0 ? (g.currentValue / g.targetValue) * 100 : 0;
        return acc + Math.min(100, Math.max(0, pct));
      }, 0);
      return Math.round(totalPct / goals.length);
    }
    if (buildHabits.length > 0) {
      return Math.round((doneHabitsCount / buildHabits.length) * 100);
    }
    return 0;
  }, [goals, buildHabits.length, doneHabitsCount]);

  return (
    <div className="dashboard-wrapper">
      {/* TẦNG 1: Thẻ chào mừng & chuỗi điểm danh */}
      <section className="dash-hero-card">
        <div className="dash-hero-decor-blob" aria-hidden="true" />
        <div className="dash-hero-sparkle" aria-hidden="true">✦</div>

        <div className="dash-hero-top">
          <div className="dash-greeting-row">
            {editingName ? (
              <form
                className="name-edit-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveDisplayName(displayName);
                }}
              >
                <span>Chào</span>
                <input
                  autoFocus
                  className="name-inline-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  onBlur={() => saveDisplayName(displayName)}
                />
                <span>, tiếp tục nhé.</span>
              </form>
            ) : (
              <h1 className="dash-greeting-title">
                Chào {displayName}, tiếp tục nhé.
                <button
                  className="edit-name-btn"
                  onClick={() => setEditingName(true)}
                  title="Đổi tên hiển thị"
                >
                  <Pencil size={14} />
                </button>
              </h1>
            )}
          </div>

          <div className="dash-mascot-badge" aria-hidden="true" title="Cùng giữ nhịp mỗi ngày!">
            {userProfile?.avatarEmoji || '🦝'}
          </div>
        </div>

        {/* Nguyên tắc cốt lõi đã ghim từ Hồ sơ (hoặc Châm ngôn sống) */}
        {currentPinnedRule ? (
          <div className="dash-principle-strip">
            <div
              className="dash-principle-left"
              onClick={() => onNavigate('profile')}
              title="Bấm để mở Bộ Quy tắc trong Hồ sơ"
            >
              <span className="dash-principle-badge">
                <Star size={11} fill="currentColor" />{' '}
                {getRuleCategoryMeta(currentPinnedRule.category).icon}{' '}
                {getRuleCategoryMeta(currentPinnedRule.category).label}
              </span>
              <span className="dash-principle-text">
                {currentPinnedRule.text}
              </span>
            </div>
            {pinnedRules.length > 1 && (
              <button
                type="button"
                className="dash-principle-next"
                onClick={() => setRuleIdx((i) => (i + 1) % pinnedRules.length)}
                title="Đổi sang quy tắc ghim tiếp theo"
              >
                <RefreshCw size={12} />
                <span>
                  {(ruleIdx % pinnedRules.length) + 1}/{pinnedRules.length}
                </span>
              </button>
            )}
          </div>
        ) : userProfile?.motto ? (
          <div
            className="dash-principle-strip motto-only"
            onClick={() => onNavigate('profile')}
          >
            <span className="dash-principle-text">
              ✦ “{userProfile.motto}”
            </span>
          </div>
        ) : null}

        {/* Thanh lịch ngày + chuỗi điểm danh 7 ngày */}
        <div className="dash-streak-bar">
          <div className="dash-cal-badge">
            <span className="dash-cal-month">{monthLabel}</span>
            <div className="dash-cal-body">
              <strong>{dayNum}</strong>
              <span>{weekdayLabel}</span>
            </div>
          </div>

          <div className="dash-streak-summary">
            <span className="dash-flame-circle">
              <Flame size={16} />
            </span>
            <div>
              <div className="dash-streak-num">{overallStreak} ngày</div>
              <div className="dash-streak-sub">Chuỗi điểm danh</div>
            </div>
          </div>

          <div className="dash-week-days">
            {weekDays.map((d) => (
              <div
                key={d.key}
                className={`dash-day-col ${d.isToday ? 'is-today' : ''}`}
              >
                <span className="dash-day-label">{d.label}</span>
                {d.isDone ? (
                  <span className="dash-day-dot done">
                    <Check size={11} strokeWidth={3} />
                  </span>
                ) : d.isFuture ? (
                  <span className="dash-day-dot future" />
                ) : (
                  <span className="dash-day-dot empty" />
                )}
              </div>
            ))}
          </div>

          <div className="dash-week-meta">
            <span className="dash-week-meta-label">Tuần này</span>
            <strong>{weekDoneCount}/7 ngày</strong>
          </div>

          <button
            className={`dash-checkin-pill ${todayJournal ? 'checked' : ''}`}
            onClick={() => onNavigate('journal')}
          >
            <CheckCircle2 size={14} />
            <span>
              {todayJournal
                ? `Đã điểm danh ${(MOOD_META[todayJournal.mood] ?? MOOD_META.neutral).emoji}`
                : 'Viết nhật ký'}
            </span>
          </button>
        </div>
      </section>

      {/* TẦNG 2: Hàng thẻ tính năng pastel dán băng keo washi */}
      <section className="dash-tiles-section">
        <div className="dash-section-heading">
          <h2>Hôm nay làm gì?</h2>
          <span className="dash-heading-line" />
          <p>Mỗi ngày một chút, đều đặn là được.</p>
        </div>

        <div className="dash-tiles-grid">
          <button
            className="dash-tile tile-blue"
            onClick={() => onNavigate('journal')}
          >
            <span className="tile-badge">{allJournals.length} BÀI</span>
            <h3>Nhật ký</h3>
            <p>Ghi lại tâm trạng, giấc ngủ và điểm sáng</p>
            <div className="tile-art">
              <BookHeart size={28} />
            </div>
          </button>

          <button
            className="dash-tile tile-purple"
            onClick={() => onNavigate('planner')}
          >
            <span className="tile-badge">
              {doneHabitsCount}/{buildHabits.length} XONG
            </span>
            <h3>Thói quen</h3>
            <p>Điểm danh hằng ngày, giữ chuỗi liên tục</p>
            <div className="tile-art">
              <Flame size={28} />
            </div>
          </button>

          <button
            className="dash-tile tile-peach"
            onClick={() => onNavigate('planner')}
          >
            <span className="tile-badge">{goals.length} MỤC TIÊU</span>
            <h3>Lộ trình</h3>
            <p>Theo dõi tiến độ và cột mốc từng bước</p>
            <div className="tile-art">
              <Target size={28} />
            </div>
          </button>

          <button
            className="dash-tile tile-mint"
            onClick={() => onNavigate('calendar')}
          >
            <span className="tile-badge">{allEventsCount} SỰ KIỆN</span>
            <h3>Bảng lịch</h3>
            <p>Lịch trình tháng, thẻ việc và ghi chú ngày</p>
            <div className="tile-art">
              <CalendarDays size={28} />
            </div>
          </button>

          <button
            className="dash-tile tile-pink"
            onClick={() => onCreatePage?.()}
          >
            <span className="tile-badge">{pagesCount} TRANG</span>
            <h3>Tài liệu</h3>
            <p>Ghi chú dạng khối, công thức toán & mục lục</p>
            <div className="tile-art">
              <FileText size={28} />
            </div>
          </button>

          <button
            className="dash-tile tile-yellow"
            onClick={() => onNavigate('profile')}
          >
            <span className="tile-badge">{coursesCount} MÔN HỌC</span>
            <h3>Hồ sơ & GPA</h3>
            <p>Tính điểm GPA, giả lập điểm và két sắt</p>
            <div className="tile-art">
              <GraduationCap size={28} />
            </div>
          </button>
        </div>
      </section>

      {/* Đếm ngược Deadline & Kỳ thi */}
      <CountdownWidget />

      {(crmHighlights.birthdays.length > 0 || crmHighlights.overdue.length > 0) && (
        <section
          className="crm-dash-banner"
          onClick={() => onNavigate('crm')}
          title="Bấm để mở Personal CRM"
        >
          <div className="crm-dash-banner-left">
            {crmHighlights.birthdays.length > 0 && (
              <span className="crm-dash-pill birthday">
                <Cake size={13} /> Sinh nhật:{' '}
                {crmHighlights.birthdays
                  .slice(0, 2)
                  .map((b) =>
                    b.days === 0 ? `${b.name} (Hôm nay!)` : `${b.name} (${b.days}n)`
                  )
                  .join(', ')}
              </span>
            )}
            {crmHighlights.overdue.length > 0 && (
              <span className="crm-dash-pill overdue">
                <Users size={13} /> {crmHighlights.overdue.length} người đến hạn hỏi thăm
              </span>
            )}
          </div>
          <span className="link-btn">
            Mở CRM <ArrowRight size={13} />
          </span>
        </section>
      )}

      {/* TẦNG 3: Lưới 2 cột — Kế hoạch hôm nay (trái) & Lộ trình (phải) */}
      <section className="dash-bottom-grid">
        {/* Cột trái: Kế hoạch hôm nay */}
        <div className="dash-plan-card">
          <div className="plan-washi-tape" aria-hidden="true" />
          <div className="dash-plan-header">
            <div className="dash-plan-title-group">
              <span className="dash-plan-icon">
                <CheckSquare size={18} />
              </span>
              <h2>Kế hoạch hôm nay.</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="cal-btn"
                onClick={() => onNavigate('tasks')}
                title="Mở Ma trận Eisenhower & Time Blocking"
              >
                Ma trận &amp; Lịch giờ ({allPendingTasksCount}) <ArrowRight size={13} />
              </button>
              <div className="dash-plan-circle-badge">
                <strong>
                  {completedPlanCount}/{todayPlanItems.length}
                </strong>
                <span>việc</span>
              </div>
            </div>
          </div>

          {todayPlanItems.length === 0 ? (
            <div className="plan-empty-box">
              <p>Chưa có sự kiện hay thói quen nào cho hôm nay.</p>
              <div className="plan-empty-actions">
                <button className="btn-next-pill" onClick={() => onNavigate('calendar')}>
                  + Thêm lịch hôm nay
                </button>
                <button className="cal-btn" onClick={() => onNavigate('planner')}>
                  + Tạo thói quen
                </button>
              </div>
            </div>
          ) : (
            <div className="plan-items-list">
              {todayPlanItems.map((item, idx) => {
                const isNext = idx === firstPendingIndex;
                return (
                  <div
                    key={item.id}
                    className={`plan-item-card ${item.done ? 'is-done' : ''} ${
                      isNext ? 'is-next' : ''
                    }`}
                    onClick={item.onToggle}
                  >
                    <div className="plan-item-left">
                      <span
                        className={`plan-item-icon ${
                          item.iconType === 'habit' ? 'habit' : 'event'
                        }`}
                      >
                        {item.iconType === 'habit' ? (
                          <Flame size={15} />
                        ) : (
                          <CheckSquare size={15} />
                        )}
                      </span>
                      <div className="plan-item-text">
                        <span className="plan-item-cat" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {item.category}
                          {item.priority && (
                            <span
                              className="task-priority-badge"
                              style={{
                                color: PRIORITY_META[item.priority].color,
                                background: PRIORITY_META[item.priority].bg,
                              }}
                            >
                              {PRIORITY_META[item.priority].short}
                            </span>
                          )}
                        </span>
                        <strong className="plan-item-title">{item.title}</strong>
                      </div>
                    </div>

                    <div className="plan-item-right">
                      {item.done ? (
                        <span className="stamp-done">ĐÃ XONG</span>
                      ) : isNext ? (
                        <>
                          <button
                            type="button"
                            className="plan-focus-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              startTaskFocus(item.title, item.focusMeta);
                            }}
                            title="Bật đồng hồ Focus cho việc này"
                          >
                            <Play size={11} /> Tập trung
                          </button>
                          <button
                            className="btn-next-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              item.onToggle();
                            }}
                          >
                            Tiếp theo
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="plan-focus-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              startTaskFocus(item.title, item.focusMeta);
                            }}
                            title="Bật đồng hồ Focus cho việc này"
                          >
                            <Play size={11} /> Focus
                          </button>
                          <span className="plan-item-meta">{item.meta}</span>
                          <MoreHorizontal size={16} className="plan-more-icon" />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cột phải: Lộ trình & Mục tiêu */}
        <div className="dash-roadmap-card">
          <div className="dash-roadmap-header">
            <div className="dash-plan-title-group">
              <span className="dash-roadmap-icon">
                <Target size={16} />
              </span>
              <h2>Lộ trình.</h2>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="button"
                className="roadmap-open-btn"
                onClick={() => onNavigate('insights')}
                title="Mở biểu đồ Insights tổng hợp"
              >
                <BarChart3 size={13} /> Insights
              </button>
              <button
                type="button"
                className="roadmap-open-btn"
                onClick={() => onNavigate('whiteboard')}
                title="Mở Bảng trắng vô cực"
              >
                <Palette size={13} /> Sơ đồ
              </button>
              <button className="roadmap-open-btn" onClick={() => onNavigate('planner')}>
                Mở <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="roadmap-big-pct">{overallGoalPercent}%</div>
          <p className="roadmap-subtitle">
            {goals.length > 0
              ? `chặng đường hoàn thành ${goals.length} mục tiêu`
              : 'tiến độ thói quen hôm nay'}
          </p>

          <div className="roadmap-bar-wrap">
            <div className="roadmap-bar-track">
              <div
                className="roadmap-bar-fill"
                style={{ width: `${Math.max(4, overallGoalPercent)}%` }}
              />
              <span className="roadmap-bar-marker" />
            </div>
            <div className="roadmap-bar-caption">Mốc hoàn thành</div>
          </div>

          <div className="roadmap-mini-stats">
            <div className="roadmap-mini-box">
              <span>Thói quen hôm nay</span>
              <strong>
                {doneHabitsCount}/{buildHabits.length}
              </strong>
            </div>
            <div className="roadmap-mini-box">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Timer size={11} /> Tập trung hôm nay
              </span>
              <strong>
                {todayFocusMinutes} phút
              </strong>
            </div>
          </div>

          <div className="roadmap-chapter-list">
            {goals.length === 0 ? (
              <div
                className="roadmap-chapter-item active"
                onClick={() => onNavigate('planner')}
              >
                <div className="roadmap-chapter-top">
                  <span>Bắt đầu lộ trình</span>
                  <span>0/1</span>
                </div>
                <strong>Tạo mục tiêu đầu tiên của bạn</strong>
              </div>
            ) : (
              goals.slice(0, 3).map((g, index) => (
                <div
                  key={g.id}
                  className={`roadmap-chapter-item ${index === 0 ? 'active' : ''}`}
                  onClick={() => onNavigate('planner')}
                >
                  <div className="roadmap-chapter-top">
                    <span>{g.category || `Mục tiêu ${index + 1}`}</span>
                    <span>
                      {g.currentValue}/{g.targetValue}
                      {g.unit ? ` ${g.unit}` : ''}
                    </span>
                  </div>
                  <strong>{g.title}</strong>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Ghi chú nhanh (Quick Notes) đồng bộ phong cách giấy kem */}
      <section className="dash-card dash-quicknotes-card">
        <div className="dash-card-header">
          <h3>
            <StickyNote size={16} /> Ghi chú nhanh (Quick Notes)
          </h3>
          <span className="muted-hint">{quickNotes.length} ghi chú</span>
        </div>

        <form className="inline-add-form" onSubmit={addQuickNote}>
          <input
            type="text"
            className="modal-input"
            placeholder="Ghi nhanh một ý tưởng, từ vựng vừa gặp, hoặc việc cần nhớ (Enter)..."
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button type="submit" className="btn-next-pill">
            <Plus size={14} /> Lưu
          </button>
        </form>

        {quickNotes.length > 0 && (
          <div className="quick-notes-grid">
            {quickNotes.map((qn) => (
              <div key={qn.id} className="quick-note-chip">
                <span>{qn.text}</span>
                <button
                  className="todo-del-btn"
                  onClick={() => deleteQuickNote(qn.id)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {onJumpTarget && quickNotes.length > 0 && (
          <WikiLinksBar
            text={quickNotes.map((q) => q.text).join(' ')}
            onJumpTarget={onJumpTarget}
            onCreatePageFromLink={onCreatePageFromLink}
            compact
          />
        )}
      </section>
    </div>
  );
}
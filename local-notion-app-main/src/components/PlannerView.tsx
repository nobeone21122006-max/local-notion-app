import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Target,
  Flame,
  Plus,
  Trash2,
  Check,
  X,
  CheckSquare,
  ShieldBan,
  RotateCcw,
  Layers,
  Timer,
} from 'lucide-react';
import {
  db,
  getTodayKey,
  type Habit,
  type HabitType,
  type Goal,
} from '../db';
import { useIsMobile } from '../hooks/useIsMobile';

function getLast7Days(): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    result.push({
      key: `${y}-${m}-${day}`,
      label: `${day}/${m}`,
    });
  }
  return result;
}

export function calculateStreak(completedDates: string[]): number {
  const set = new Set(completedDates || []);
  let streak = 0;
  const cursor = new Date();
  const todayStr = getTodayKey();
  if (!set.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const key = `${y}-${m}-${d}`;
    if (set.has(key)) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function daysSinceDateKey(dateKey?: string): number {
  if (!dateKey) return 0;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const startUtc = Date.UTC(y, m - 1, d);
  return Math.max(0, Math.round((todayUtc - startUtc) / (1000 * 60 * 60 * 24)));
}

const GOAL_CATEGORIES = ['Tiếng Anh', 'Sức khỏe', 'Học tập', 'Kỹ năng', 'Cá nhân'];
const AREA_COLORS = ['#3b82f6', '#8b5cf6', '#10b981', '#e46548', '#d97706', '#ec4899'];

export function PlannerView() {
  const isMobile = useIsMobile();
  const todayKey = getTodayKey();
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const goals =
    useLiveQuery(() => db.goals.orderBy('updatedAt').reverse().toArray()) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray()) ?? [];
  const focusSessions = useLiveQuery(() => db.focusSessions.toArray()) ?? [];

  const last7Days = getLast7Days();

  // Lọc theo Mảng cuộc sống
  const [selectedAreaId, setSelectedAreaId] = useState<string>('all');
  const [addingArea, setAddingArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaIcon, setNewAreaIcon] = useState('✨');
  const [newAreaColor, setNewAreaColor] = useState(AREA_COLORS[0]);

  // State thêm thói quen (Build / Quit)
  const [habitName, setHabitName] = useState('');
  const [habitType, setHabitType] = useState<HabitType>('build');
  const [habitCat, setHabitCat] = useState('Sức khỏe');
  const [habitAreaId, setHabitAreaId] = useState<string>('');
  const [habitGoalId, setHabitGoalId] = useState<string>('');

  // State thêm mục tiêu
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCat, setGoalCat] = useState('Tiếng Anh');
  const [goalAreaId, setGoalAreaId] = useState<string>('');
  const [goalDeadline, setGoalDeadline] = useState<string>('');
  const [goalCurrent, setGoalCurrent] = useState(0);
  const [goalTarget, setGoalTarget] = useState(100);
  const [goalUnit, setGoalUnit] = useState('%');

  const [milestoneInputs, setMilestoneInputs] = useState<Record<number, string>>({});

  const areaMap = useMemo(() => {
    const m = new Map<number, (typeof areas)[number]>();
    areas.forEach((a) => a.id && m.set(a.id, a));
    return m;
  }, [areas]);

  const goalMap = useMemo(() => {
    const m = new Map<number, (typeof goals)[number]>();
    goals.forEach((g) => g.id && m.set(g.id, g));
    return m;
  }, [goals]);

  const visibleHabits = useMemo(() => {
    if (selectedAreaId === 'all') return habits;
    return habits.filter((h) => String(h.areaId ?? '') === selectedAreaId);
  }, [habits, selectedAreaId]);

  const buildHabits = useMemo(
    () => visibleHabits.filter((h) => (h.type || 'build') === 'build'),
    [visibleHabits]
  );

  const quitHabits = useMemo(
    () => visibleHabits.filter((h) => h.type === 'quit'),
    [visibleHabits]
  );

  const visibleGoals = useMemo(() => {
    if (selectedAreaId === 'all') return goals;
    return goals.filter((g) => String(g.areaId ?? '') === selectedAreaId);
  }, [goals, selectedAreaId]);

  const addLifeArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    await db.lifeAreas.add({
      name: newAreaName.trim(),
      icon: newAreaIcon.trim() || '📌',
      color: newAreaColor,
      createdAt: Date.now(),
    });
    setNewAreaName('');
    setAddingArea(false);
  };

  const deleteLifeArea = async (id?: number) => {
    if (!id) return;
    if (!window.confirm('Xóa mảng cuộc sống này? Các mục tiêu và thói quen vẫn được giữ nguyên.')) {
      return;
    }
    await db.lifeAreas.delete(id);
    if (selectedAreaId === String(id)) setSelectedAreaId('all');
  };

  const addHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitName.trim()) return;
    await db.habits.add({
      name: habitName.trim(),
      category: habitCat,
      type: habitType,
      quitStartDate: habitType === 'quit' ? todayKey : undefined,
      areaId: habitAreaId ? Number(habitAreaId) : null,
      goalId: habitGoalId ? Number(habitGoalId) : null,
      completedDates: [],
      createdAt: Date.now(),
    });
    setHabitName('');
  };

  const toggleHabitDate = async (habit: Habit, dateKey: string) => {
    if (!habit.id) return;
    const dates = Array.isArray(habit.completedDates) ? habit.completedDates : [];
    const exists = dates.includes(dateKey);
    const updated = exists
      ? dates.filter((d) => d !== dateKey)
      : [...dates, dateKey];
    await db.habits.update(habit.id, { completedDates: updated });
  };

  const resetQuitHabit = async (habit: Habit) => {
    if (!habit.id) return;
    if (!window.confirm(`Đặt lại chuỗi kiêng "${habit.name}" bắt đầu lại từ hôm nay?`)) {
      return;
    }
    await db.habits.update(habit.id, { quitStartDate: todayKey });
  };

  const deleteHabit = async (id?: number) => {
    if (id) await db.habits.delete(id);
  };

  const addGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await db.goals.add({
      title: goalTitle.trim(),
      category: goalCat,
      areaId: goalAreaId ? Number(goalAreaId) : null,
      deadline: goalDeadline || undefined,
      currentValue: Number(goalCurrent) || 0,
      targetValue: Number(goalTarget) || 100,
      unit: goalUnit.trim(),
      milestones: [],
      updatedAt: Date.now(),
    });
    setGoalTitle('');
    setGoalCurrent(0);
    setGoalTarget(100);
    setGoalUnit('%');
    setGoalDeadline('');
    setShowGoalForm(false);
  };

  const updateGoalValue = async (goal: Goal, newVal: number) => {
    if (!goal.id) return;
    await db.goals.update(goal.id, {
      currentValue: newVal,
      updatedAt: Date.now(),
    });
  };

  const addMilestone = async (goal: Goal) => {
    if (!goal.id) return;
    const text = (milestoneInputs[goal.id] || '').trim();
    if (!text) return;
    await db.goals.update(goal.id, {
      milestones: [
        ...(goal.milestones || []),
        { id: `${Date.now()}`, text, done: false },
      ],
      updatedAt: Date.now(),
    });
    setMilestoneInputs((prev) => ({ ...prev, [goal.id!]: '' }));
  };

  const toggleMilestone = async (goal: Goal, milestoneId: string) => {
    if (!goal.id) return;
    await db.goals.update(goal.id, {
      milestones: (goal.milestones || []).map((m) =>
        m.id === milestoneId ? { ...m, done: !m.done } : m
      ),
      updatedAt: Date.now(),
    });
  };

  const removeMilestone = async (goal: Goal, milestoneId: string) => {
    if (!goal.id) return;
    await db.goals.update(goal.id, {
      milestones: (goal.milestones || []).filter((m) => m.id !== milestoneId),
      updatedAt: Date.now(),
    });
  };

  const deleteGoal = async (id?: number) => {
    if (id) await db.goals.delete(id);
  };

  return (
    <div className="planner-wrapper">
      {/* PHẦN 0: MẢNG CUỘC SỐNG (LIFE AREAS - GRIPLY) */}
      <section className="planner-section">
        <div className="section-header-row" style={{ marginBottom: 10 }}>
          <h2>
            <Layers size={18} /> Mảng cuộc sống (Life Areas)
          </h2>
          <button
            type="button"
            className="cal-btn"
            onClick={() => setAddingArea((v) => !v)}
          >
            {addingArea ? <X size={13} /> : <Plus size={13} />}
            <span>{addingArea ? 'Đóng' : 'Thêm mảng'}</span>
          </button>
        </div>

        {addingArea && (
          <form className="area-add-form" onSubmit={addLifeArea}>
            <input
              type="text"
              className="modal-input"
              style={{ width: 64, textAlign: 'center' }}
              value={newAreaIcon}
              onChange={(e) => setNewAreaIcon(e.target.value)}
              title="Emoji biểu tượng"
            />
            <input
              type="text"
              className="modal-input"
              placeholder="Tên mảng (vd: Tài chính, CLB, Đọc sách)..."
              value={newAreaName}
              onChange={(e) => setNewAreaName(e.target.value)}
              autoFocus
            />
            <div className="area-color-dots">
              {AREA_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`area-color-dot ${newAreaColor === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setNewAreaColor(c)}
                />
              ))}
            </div>
            <button type="submit" className="btn-next-pill">
              <Plus size={13} /> Lưu
            </button>
          </form>
        )}

        <div className="area-pills-row">
          <button
            type="button"
            className={`area-pill ${selectedAreaId === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedAreaId('all')}
          >
            Tất cả ({goals.length} mục tiêu · {habits.length} thói quen)
          </button>
          {areas.map((a) => {
            const countGoals = goals.filter((g) => g.areaId === a.id).length;
            const countTasks = tasks.filter(
              (t) => t.areaId === a.id && t.status !== 'done'
            ).length;
            return (
              <div
                key={a.id}
                className={`area-pill ${
                  selectedAreaId === String(a.id) ? 'active' : ''
                }`}
                style={{
                  borderColor:
                    selectedAreaId === String(a.id) ? a.color : undefined,
                }}
                onClick={() => setSelectedAreaId(String(a.id))}
              >
                <span
                  className="area-dot-indicator"
                  style={{ background: a.color }}
                />
                <span>
                  {a.icon} {a.name}
                </span>
                <span className="area-pill-meta">
                  {countGoals} MT · {countTasks} việc
                </span>
                <button
                  type="button"
                  className="todo-del-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteLifeArea(a.id);
                  }}
                  title="Xóa mảng"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* PHẦN 1: THÓI QUEN (XÂY THÓI QUEN TỐT + BỎ THÓI QUEN XẤU) */}
      <section className="planner-section">
        <div className="section-header-row">
          <h2>
            <Flame size={19} /> Thói quen hằng ngày &amp; Bỏ thói quen xấu
          </h2>
          <span className="muted-hint">
            {buildHabits.length} xây dựng · {quitHabits.length} cần bỏ
          </span>
        </div>

        <form className="habit-add-extended" onSubmit={addHabit}>
          <input
            type="text"
            className="modal-input"
            placeholder={
              habitType === 'build'
                ? 'Thói quen tốt mới (vd: Học 30 từ IELTS, Tập thể dục)...'
                : 'Thói quen xấu cần bỏ (vd: Thức khuya sau 12h, Lướt TikTok)...'
            }
            value={habitName}
            onChange={(e) => setHabitName(e.target.value)}
          />
          <select
            className="modal-input"
            value={habitType}
            onChange={(e) => setHabitType(e.target.value as HabitType)}
          >
            <option value="build">🔥 Xây thói quen tốt</option>
            <option value="quit">🛡️ Bỏ thói quen xấu</option>
          </select>
          <select
            className="modal-input"
            value={habitCat}
            onChange={(e) => setHabitCat(e.target.value)}
          >
            {GOAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className="modal-input"
            value={habitAreaId}
            onChange={(e) => setHabitAreaId(e.target.value)}
          >
            <option value="">Mảng...</option>
            {areas.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.icon} {a.name}
              </option>
            ))}
          </select>
          <select
            className="modal-input"
            value={habitGoalId}
            onChange={(e) => setHabitGoalId(e.target.value)}
          >
            <option value="">Nối mục tiêu...</option>
            {goals.map((g) => (
              <option key={g.id} value={String(g.id)}>
                🎯 {g.title}
              </option>
            ))}
          </select>
          <button type="submit" className="cal-btn primary">
            <Plus size={14} /> Thêm
          </button>
        </form>

        {/* Bảng theo dõi 7 ngày cho Thói quen xây dựng */}
        {buildHabits.length === 0 ? (
          <p className="muted-hint">
            Chưa có thói quen xây dựng nào trong bộ lọc này.
          </p>
        ) : isMobile ? (
          <div className="mobile-habits-stack">
            {buildHabits.map((h) => {
              const dates = Array.isArray(h.completedDates) ? h.completedDates : [];
              const streak = calculateStreak(dates);
              const area = h.areaId ? areaMap.get(h.areaId) : null;
              const goal = h.goalId ? goalMap.get(h.goalId) : null;
              return (
                <div key={`mh-${h.id}`} className="mobile-habit-card">
                  <div className="mobile-habit-card-top">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="habit-name-cell">
                        <strong>{h.name}</strong>
                        <span className="habit-cat-badge">{h.category}</span>
                      </div>
                      {(area || goal) && (
                        <div className="habit-links-sub">
                          {area && (
                            <span style={{ color: area.color }}>
                              {area.icon} {area.name}
                            </span>
                          )}
                          {goal && <span>🎯 {goal.title}</span>}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="streak-pill">🔥 {streak}</span>
                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={() => void deleteHabit(h.id)}
                        title="Xóa thói quen"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="mobile-habit-days-row">
                    {last7Days.map((d) => {
                      const checked = dates.includes(d.key);
                      return (
                        <button
                          key={`mhd-${h.id}-${d.key}`}
                          type="button"
                          className={`mobile-habit-day-btn ${checked ? 'checked' : ''}`}
                          onClick={() => void toggleHabitDate(h, d.key)}
                        >
                          <span className="mobile-habit-day-lbl">{d.label.slice(0, 2)}</span>
                          <span className="mobile-habit-day-circle">
                            {checked ? <Check size={13} strokeWidth={3} /> : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="habit-table-wrap">
            <table className="habit-table">
              <thead>
                <tr>
                  <th>Thói quen</th>
                  {last7Days.map((d) => (
                    <th key={d.key} className="habit-day-col">
                      {d.label}
                    </th>
                  ))}
                  <th>Chuỗi</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {buildHabits.map((h) => {
                  const dates = Array.isArray(h.completedDates)
                    ? h.completedDates
                    : [];
                  const streak = calculateStreak(dates);
                  const area = h.areaId ? areaMap.get(h.areaId) : null;
                  const goal = h.goalId ? goalMap.get(h.goalId) : null;

                  return (
                    <tr key={h.id}>
                      <td>
                        <div className="habit-name-cell">
                          <strong>{h.name}</strong>
                          <span className="habit-cat-badge">{h.category}</span>
                        </div>
                        {(area || goal) && (
                          <div className="habit-links-sub">
                            {area && (
                              <span style={{ color: area.color }}>
                                {area.icon} {area.name}
                              </span>
                            )}
                            {goal && <span>🎯 {goal.title}</span>}
                          </div>
                        )}
                      </td>
                      {last7Days.map((d) => {
                        const checked = dates.includes(d.key);
                        return (
                          <td key={d.key} className="habit-day-col">
                            <button
                              type="button"
                              className={`habit-check-btn ${
                                checked ? 'checked' : ''
                              }`}
                              onClick={() => void toggleHabitDate(h, d.key)}
                            >
                              {checked && <Check size={13} />}
                            </button>
                          </td>
                        );
                      })}
                      <td>
                        <span className="streak-pill">🔥 {streak} ngày</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="todo-del-btn"
                          onClick={() => void deleteHabit(h.id)}
                          title="Xóa thói quen"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Khu vực Bỏ thói quen xấu (Anti-habits kiểu Lunatask) */}
        {quitHabits.length > 0 && (
          <div className="quit-habits-section">
            <h3 className="quit-habits-title">
              <ShieldBan size={15} /> Đang cai / Bỏ thói quen xấu
            </h3>
            <div className="quit-habits-grid">
              {quitHabits.map((h) => {
                const cleanDays = daysSinceDateKey(h.quitStartDate || todayKey);
                const area = h.areaId ? areaMap.get(h.areaId) : null;
                return (
                  <div key={h.id} className="quit-habit-card">
                    <div className="quit-habit-top">
                      <div>
                        <strong>{h.name}</strong>
                        <div className="muted-hint" style={{ fontSize: 11.5 }}>
                          Từ ngày {h.quitStartDate || todayKey}
                          {area ? ` · ${area.icon} ${area.name}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={() => void deleteHabit(h.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="quit-habit-bottom">
                      <span className="quit-days-badge">
                        🛡️ Đã tránh được {cleanDays} ngày
                      </span>
                      <button
                        type="button"
                        className="cal-btn"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={() => void resetQuitHabit(h)}
                        title="Đặt lại chuỗi từ hôm nay nếu lỡ tái phạm"
                      >
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* PHẦN 2: MỤC TIÊU DÀI HẠN NỐI TRỰC TIẾP VỚI THÓI QUEN, VIỆC & GIỜ FOCUS */}
      <section className="planner-section">
        <div className="section-header-row">
          <h2>
            <Target size={19} /> Mục tiêu &amp; Tiến độ liên kết
          </h2>
          <button
            type="button"
            className="cal-btn primary"
            onClick={() => setShowGoalForm((v) => !v)}
          >
            <Plus size={14} /> Tạo mục tiêu mới
          </button>
        </div>

        {showGoalForm && (
          <form className="goal-create-card" onSubmit={addGoal}>
            <div className="goal-form-grid-ext">
              <input
                type="text"
                className="modal-input"
                placeholder="Tên mục tiêu (vd: IELTS 7.0, Xong 16 tuần Pwnable)..."
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                required
              />
              <select
                className="modal-input"
                value={goalCat}
                onChange={(e) => setGoalCat(e.target.value)}
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="modal-input"
                value={goalAreaId}
                onChange={(e) => setGoalAreaId(e.target.value)}
              >
                <option value="">Mảng cuộc sống...</option>
                {areas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.icon} {a.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                className="modal-input"
                value={goalDeadline}
                onChange={(e) => setGoalDeadline(e.target.value)}
                title="Hạn hoàn thành (tùy chọn)"
              />
            </div>

            <div className="goal-form-metrics">
              <label>
                Hiện tại:
                <input
                  type="number"
                  step="any"
                  className="modal-input"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(Number(e.target.value))}
                />
              </label>
              <label>
                Mục tiêu:
                <input
                  type="number"
                  step="any"
                  className="modal-input"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(Number(e.target.value))}
                />
              </label>
              <label>
                Đơn vị:
                <input
                  type="text"
                  className="modal-input"
                  placeholder="điểm, bài, %..."
                  value={goalUnit}
                  onChange={(e) => setGoalUnit(e.target.value)}
                />
              </label>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="cal-btn"
                onClick={() => setShowGoalForm(false)}
              >
                Hủy
              </button>
              <button type="submit" className="cal-btn primary">
                Lưu mục tiêu
              </button>
            </div>
          </form>
        )}

        <div className="goals-grid">
          {visibleGoals.map((g) => {
            const pct =
              g.targetValue > 0
                ? Math.min(
                    100,
                    Math.max(0, Math.round((g.currentValue / g.targetValue) * 100))
                  )
                : 0;
            const area = g.areaId ? areaMap.get(g.areaId) : null;
            const linkedHabits = habits.filter((h) => h.goalId === g.id);
            const linkedHabitsDoneToday = linkedHabits.filter((h) =>
              (h.completedDates || []).includes(todayKey)
            ).length;
            const linkedTasks = tasks.filter((t) => t.goalId === g.id);
            const linkedTasksDone = linkedTasks.filter(
              (t) => t.status === 'done'
            ).length;
            const linkedFocusMin = Math.round(
              focusSessions
                .filter((s) => s.goalId === g.id)
                .reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
            );

            return (
              <div key={g.id} className="goal-card">
                <div className="goal-card-top">
                  <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                      <span className="habit-cat-badge">{g.category}</span>
                      {area && (
                        <span
                          className="habit-cat-badge"
                          style={{
                            border: `1px solid ${area.color}`,
                            color: area.color,
                          }}
                        >
                          {area.icon} {area.name}
                        </span>
                      )}
                      {g.deadline && (
                        <span className="muted-hint" style={{ fontSize: 11 }}>
                          Hạn: {g.deadline}
                        </span>
                      )}
                    </div>
                    <h3>{g.title}</h3>
                  </div>
                  <button
                    type="button"
                    className="todo-del-btn"
                    onClick={() => void deleteGoal(g.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                {/* Thanh tiến độ */}
                <div className="progress-row">
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="progress-pct">{pct}%</span>
                </div>

                <div className="goal-metric-editor">
                  <span>Tiến độ:</span>
                  <input
                    type="number"
                    step="any"
                    className="metric-small-input"
                    value={g.currentValue}
                    onChange={(e) =>
                      void updateGoalValue(g, Number(e.target.value))
                    }
                  />
                  <span>
                    / {g.targetValue} {g.unit}
                  </span>
                </div>

                {/* Dải liên kết tự động từ Thói quen, Công việc & Focus (kiểu Griply) */}
                {(linkedHabits.length > 0 ||
                  linkedTasks.length > 0 ||
                  linkedFocusMin > 0) && (
                  <div className="goal-linked-strip">
                    {linkedHabits.length > 0 && (
                      <span>
                        <Flame size={11} /> Thói quen: {linkedHabitsDoneToday}/
                        {linkedHabits.length}
                      </span>
                    )}
                    {linkedTasks.length > 0 && (
                      <span>
                        <CheckSquare size={11} /> Việc: {linkedTasksDone}/
                        {linkedTasks.length}
                      </span>
                    )}
                    {linkedFocusMin > 0 && (
                      <span>
                        <Timer size={11} /> Focus: {linkedFocusMin}p
                      </span>
                    )}
                  </div>
                )}

                {/* Cột mốc (Milestones) */}
                <div className="goal-milestones">
                  <div className="notion-prop-label">
                    <CheckSquare size={12} /> Cột mốc hành động
                  </div>
                  {(g.milestones || []).map((m) => (
                    <div key={m.id} className="todo-item-row">
                      <label className="todo-label">
                        <input
                          type="checkbox"
                          checked={m.done}
                          onChange={() => void toggleMilestone(g, m.id)}
                        />
                        <span className={m.done ? 'todo-done' : ''}>
                          {m.text}
                        </span>
                      </label>
                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={() => void removeMilestone(g, m.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  <div className="todo-add-row">
                    <input
                      type="text"
                      className="todo-add-input"
                      placeholder="+ Thêm cột mốc (Enter)..."
                      value={g.id ? milestoneInputs[g.id] || '' : ''}
                      onChange={(e) =>
                        g.id &&
                        setMilestoneInputs((prev) => ({
                          ...prev,
                          [g.id!]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addMilestone(g);
                        }
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

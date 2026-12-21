// src/components/TasksWorkspaceView.tsx
import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckSquare,
  LayoutGrid,
  Clock,
  Plus,
  Play,
  Trash2,
  AlertTriangle,
  Calendar,
  Target,
  ChevronLeft,
  ChevronRight,
  Flame,
  X,
  Check,
  Filter,
  GitBranch,
  ExternalLink,
  RefreshCw,
  Download,
  Lock,
  Loader2,
} from 'lucide-react';
import {
  db,
  EISENHOWER_META,
  formatDateToKey,
  getTodayKey,
  PRIORITY_META,
  type EisenhowerQuad,
  type Habit,
  type TaskItem,
  type TaskPriority,
} from '../db';
import { useFocus } from '../contexts/FocusContext';
import { useIsMobile } from '../hooks/useIsMobile';
import {
  fetchRepoOpenIssues,
  getSavedGitHubRepos,
  normalizeRepoInput,
  saveGitHubRepos,
  type GitHubIssueItem,
} from '../services/githubIssuesService';
import {
  clearEncryptedGithubToken,
  getSessionPrivacyKey,
  hasEncryptedGithubToken,
  loadEncryptedGithubToken,
  saveEncryptedGithubToken,
} from '../utils/privacyCrypto';

type SubTab = 'list' | 'eisenhower' | 'timeblock' | 'github';
type QuickFilter = 'today' | 'must' | 'unscheduled' | 'all' | 'done';

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00 -> 23:00
const PRIORITY_ORDER: Record<TaskPriority, number> = { must: 0, should: 1, want: 2 };

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return formatDateToKey(dt);
}

function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function TasksWorkspaceView() {
  const todayKey = getTodayKey();
  const { startTaskFocus } = useFocus();
  const isMobile = useIsMobile();
  const [mobileQuad, setMobileQuad] = useState<EisenhowerQuad>('q1');
  const [mobileSlotPickerHour, setMobileSlotPickerHour] = useState<string | null>(null);

  const tasks =
    useLiveQuery(() => db.tasks.orderBy('updatedAt').reverse().toArray()) ?? [];
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray()) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];

  const [subTab, setSubTab] = useState<SubTab>('list');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('today');
  const [selectedAreaId, setSelectedAreaId] = useState<string>('all');
  const [selectedGoalId, setSelectedGoalId] = useState<string>('all');

  // Form thêm nhanh ở tab Danh sách
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('must');
  const [newQuad, setNewQuad] = useState<EisenhowerQuad>('q1');
  const [newDate, setNewDate] = useState<string>(todayKey);
  const [newDuration, setNewDuration] = useState<number>(30);
  const [newAreaId, setNewAreaId] = useState<string>('');
  const [newGoalId, setNewGoalId] = useState<string>('');

  // State thêm nhanh ở từng ô Ma trận Eisenhower
  const [quadInputs, setQuadInputs] = useState<Record<EisenhowerQuad, string>>({
    q1: '',
    q2: '',
    q3: '',
    q4: '',
  });
  const [dragOverQuad, setDragOverQuad] = useState<EisenhowerQuad | null>(null);

  // State cho Time Blocking
  const [tbDate, setTbDate] = useState<string>(todayKey);
  const [dragOverSlot, setDragOverSlot] = useState<string | null>(null);

  // State cho đồng bộ GitHub Issues (Super Productivity style)
  const [ghRepos, setGhRepos] = useState<string[]>(() => getSavedGitHubRepos());
  const [ghRepoInput, setGhRepoInput] = useState('');
  const [ghTokenInput, setGhTokenInput] = useState('');
  const [ghHasSavedToken, setGhHasSavedToken] = useState<boolean>(() =>
    hasEncryptedGithubToken()
  );
  const [ghIssues, setGhIssues] = useState<GitHubIssueItem[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghNotice, setGhNotice] = useState<string | null>(null);

  const importedIssueKeys = useMemo(() => {
    const s = new Set<string>();
    tasks.forEach((t) => {
      if (t.githubIssueId) s.add(t.githubIssueId);
    });
    return s;
  }, [tasks]);

  const handleAddGhRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeRepoInput(ghRepoInput);
    if (!norm) {
      setGhError('Định dạng repo không hợp lệ (dùng owner/repo hoặc dán link GitHub).');
      return;
    }
    setGhError(null);
    if (!ghRepos.includes(norm)) {
      const next = [...ghRepos, norm];
      setGhRepos(next);
      saveGitHubRepos(next);
    }
    setGhRepoInput('');
  };

  const handleRemoveGhRepo = (slug: string) => {
    const next = ghRepos.filter((r) => r !== slug);
    setGhRepos(next);
    saveGitHubRepos(next);
  };

  const handleSaveGhTokenEncrypted = async () => {
    setGhError(null);
    setGhNotice(null);
    const key = getSessionPrivacyKey();
    if (!key) {
      setGhError(
        'Hãy mở khóa (hoặc tạo) mã PIN riêng tư trong mục Nhật ký / CRM trước để mã hóa GitHub Token an toàn.'
      );
      return;
    }
    await saveEncryptedGithubToken(key, ghTokenInput);
    setGhHasSavedToken(hasEncryptedGithubToken());
    setGhNotice('Đã mã hóa AES-GCM và lưu GitHub Token an toàn trên máy.');
  };

  const handleClearGhToken = () => {
    clearEncryptedGithubToken();
    setGhTokenInput('');
    setGhHasSavedToken(false);
    setGhNotice('Đã xóa GitHub Token đã lưu.');
  };

  const handleFetchGitHubIssues = async () => {
    if (ghRepos.length === 0) {
      setGhError('Hãy thêm ít nhất 1 repo GitHub trước.');
      return;
    }
    setGhLoading(true);
    setGhError(null);
    setGhNotice(null);
    try {
      let tokenToUse = ghTokenInput.trim();
      if (!tokenToUse && ghHasSavedToken) {
        const key = getSessionPrivacyKey();
        if (key) {
          tokenToUse = (await loadEncryptedGithubToken(key)) || '';
        }
      }

      const collected: GitHubIssueItem[] = [];
      for (const repo of ghRepos) {
        const list = await fetchRepoOpenIssues(repo, tokenToUse || null);
        collected.push(...list);
      }
      collected.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setGhIssues(collected);
      setGhNotice(`Đã tải ${collected.length} issue đang mở từ ${ghRepos.length} repo.`);
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'Lỗi tải GitHub Issues');
    } finally {
      setGhLoading(false);
    }
  };

  const handleImportSingleIssue = async (issue: GitHubIssueItem) => {
    if (importedIssueKeys.has(issue.key)) return;
    await db.tasks.add({
      title: `[#${issue.number}] ${issue.title}`,
      date: todayKey,
      durationMin: 45,
      priority: 'should',
      eisenhower: 'q2',
      status: 'todo',
      areaId: selectedAreaId !== 'all' ? Number(selectedAreaId) : null,
      goalId: selectedGoalId !== 'all' ? Number(selectedGoalId) : null,
      estimatedPomos: 2,
      completedPomos: 0,
      note: issue.bodyPreview,
      githubIssueId: issue.key,
      githubUrl: issue.htmlUrl,
      updatedAt: Date.now(),
    });
  };

  const handleImportAllIssues = async () => {
    let added = 0;
    for (const issue of ghIssues) {
      if (!importedIssueKeys.has(issue.key)) {
        await handleImportSingleIssue(issue);
        added++;
      }
    }
    setGhNotice(
      added > 0
        ? `Đã kéo thêm ${added} issue mới vào danh sách việc hôm nay!`
        : 'Tất cả issue đang hiển thị đã có trong danh sách việc của bạn.'
    );
  };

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

  const todayMustPendingCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status !== 'done' &&
          t.priority === 'must' &&
          (!t.date || t.date === todayKey)
      ).length,
    [tasks, todayKey]
  );

  // Lọc task chung theo Area & Goal
  const scopedTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedAreaId !== 'all' && String(t.areaId ?? '') !== selectedAreaId) {
        return false;
      }
      if (selectedGoalId !== 'all' && String(t.goalId ?? '') !== selectedGoalId) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedAreaId, selectedGoalId]);

  const filteredListTasks = useMemo(() => {
    const list = scopedTasks.filter((t) => {
      if (quickFilter === 'done') return t.status === 'done';
      if (t.status === 'done') return false;
      if (quickFilter === 'today') return t.date === todayKey;
      if (quickFilter === 'must') return t.priority === 'must';
      if (quickFilter === 'unscheduled') return !t.date;
      return true;
    });
    return [...list].sort((a, b) => {
      const pDiff =
        (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1);
      if (pDiff !== 0) return pDiff;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [scopedTasks, quickFilter, todayKey]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await db.tasks.add({
      title: newTitle.trim(),
      date: newDate || undefined,
      durationMin: Number(newDuration) || 30,
      priority: newPriority,
      eisenhower: newQuad,
      status: 'todo',
      areaId: newAreaId ? Number(newAreaId) : null,
      goalId: newGoalId ? Number(newGoalId) : null,
      estimatedPomos: Math.max(1, Math.round((Number(newDuration) || 30) / 25)),
      completedPomos: 0,
      updatedAt: Date.now(),
    });
    setNewTitle('');
  };

  const handleQuickAddInQuad = async (quad: EisenhowerQuad) => {
    const text = (quadInputs[quad] || '').trim();
    if (!text) return;
    const priorityMap: Record<EisenhowerQuad, TaskPriority> = {
      q1: 'must',
      q2: 'should',
      q3: 'should',
      q4: 'want',
    };
    await db.tasks.add({
      title: text,
      date: quad === 'q1' ? todayKey : undefined,
      durationMin: 30,
      priority: priorityMap[quad],
      eisenhower: quad,
      status: 'todo',
      areaId: selectedAreaId !== 'all' ? Number(selectedAreaId) : null,
      goalId: selectedGoalId !== 'all' ? Number(selectedGoalId) : null,
      estimatedPomos: 1,
      completedPomos: 0,
      updatedAt: Date.now(),
    });
    setQuadInputs((prev) => ({ ...prev, [quad]: '' }));
  };

  const toggleTaskDone = async (task: TaskItem) => {
    if (!task.id) return;
    await db.tasks.update(task.id, {
      status: task.status === 'done' ? 'todo' : 'done',
      updatedAt: Date.now(),
    });
  };

  const updateTaskField = async (
    taskId: number | undefined,
    patch: Partial<TaskItem>
  ) => {
    if (!taskId) return;
    await db.tasks.update(taskId, { ...patch, updatedAt: Date.now() });
  };

  const deleteTask = async (taskId?: number) => {
    if (!taskId) return;
    await db.tasks.delete(taskId);
  };

  // Kéo thả Ma trận Eisenhower
  const handleTaskDragStart = (e: React.DragEvent, taskId?: number) => {
    if (!taskId) return;
    e.dataTransfer.setData('text/task-id', String(taskId));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropToQuad = async (e: React.DragEvent, quad: EisenhowerQuad) => {
    e.preventDefault();
    setDragOverQuad(null);
    const raw = e.dataTransfer.getData('text/task-id');
    const id = Number(raw);
    if (!id) return;
    await updateTaskField(id, { eisenhower: quad });
  };

  // Kéo thả Time Blocking (gán ngày + giờ bắt đầu)
  const handleDropToHour = async (e: React.DragEvent, hourStr: string) => {
    e.preventDefault();
    setDragOverSlot(null);
    const taskId = Number(e.dataTransfer.getData('text/task-id'));
    if (taskId) {
      await updateTaskField(taskId, {
        date: tbDate,
        startTime: hourStr,
      });
      return;
    }
    // Hỗ trợ kéo cả thói quen từ cột trái thả vào khung giờ -> tạo 1 block task cho hôm đó
    const habitId = Number(e.dataTransfer.getData('text/habit-id'));
    if (habitId) {
      const habit = habits.find((h) => h.id === habitId);
      if (habit) {
        await db.tasks.add({
          title: `🔥 ${habit.name}`,
          date: tbDate,
          startTime: hourStr,
          durationMin: 30,
          priority: 'should',
          eisenhower: 'q2',
          status: 'todo',
          areaId: habit.areaId ?? null,
          goalId: habit.goalId ?? null,
          estimatedPomos: 1,
          completedPomos: 0,
          updatedAt: Date.now(),
        });
      }
    }
  };

  // Dữ liệu cho Time Blocking
  const unscheduledForTimeBlock = useMemo(() => {
    return scopedTasks
      .filter((t) => t.status !== 'done' && !t.startTime)
      .sort((a, b) => {
        const aIsDay = a.date === tbDate ? 0 : 1;
        const bIsDay = b.date === tbDate ? 0 : 1;
        if (aIsDay !== bIsDay) return aIsDay - bIsDay;
        return (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1);
      });
  }, [scopedTasks, tbDate]);

  const scheduledForDate = useMemo(() => {
    return scopedTasks
      .filter((t) => t.date === tbDate && Boolean(t.startTime))
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [scopedTasks, tbDate]);

  const buildHabits = useMemo(
    () => habits.filter((h) => (h.type || 'build') === 'build'),
    [habits]
  );

  const toggleHabitToday = async (habit: Habit) => {
    if (!habit.id) return;
    const dates = Array.isArray(habit.completedDates) ? habit.completedDates : [];
    const exists = dates.includes(tbDate);
    await db.habits.update(habit.id, {
      completedDates: exists ? dates.filter((d) => d !== tbDate) : [...dates, tbDate],
    });
  };

  return (
    <div className="planner-wrapper tasks-workspace-wrapper">
      {/* Header + 3 Tab con */}
      <section className="planner-section tasks-header-card">
        <div className="tasks-top-row">
          <div>
            <h1 className="tasks-page-title">
              <CheckSquare size={22} /> Công việc &amp; Tập trung
            </h1>
            <p className="muted-hint">
              Ưu tiên Must/Should/Want, kéo thả Ma trận Eisenhower và lên khung giờ Time Blocking.
            </p>
          </div>

          <div className="tasks-subtabs">
            <button
              type="button"
              className={`profile-tab-btn ${subTab === 'list' ? 'active' : ''}`}
              onClick={() => setSubTab('list')}
            >
              <CheckSquare size={14} /> Danh sách
            </button>
            <button
              type="button"
              className={`profile-tab-btn ${subTab === 'eisenhower' ? 'active' : ''}`}
              onClick={() => setSubTab('eisenhower')}
            >
              <LayoutGrid size={14} /> Ma trận Eisenhower
            </button>
            <button
              type="button"
              className={`profile-tab-btn ${subTab === 'timeblock' ? 'active' : ''}`}
              onClick={() => setSubTab('timeblock')}
            >
              <Clock size={14} /> Time Blocking
            </button>
            <button
              type="button"
              className={`profile-tab-btn ${subTab === 'github' ? 'active' : ''}`}
              onClick={() => setSubTab('github')}
            >
              <GitBranch size={14} /> GitHub Issues
            </button>
          </div>
        </div>

        {/* Bộ lọc theo Mảng cuộc sống & Mục tiêu */}
        <div className="tasks-scope-bar">
          <span className="tasks-filter-label">
            <Filter size={13} /> Lọc trục:
          </span>
          <div className="area-pills-row">
            <button
              type="button"
              className={`area-pill ${selectedAreaId === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedAreaId('all')}
            >
              Tất cả mảng
            </button>
            {areas.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`area-pill ${
                  selectedAreaId === String(a.id) ? 'active' : ''
                }`}
                style={{
                  borderColor:
                    selectedAreaId === String(a.id) ? a.color : undefined,
                }}
                onClick={() => setSelectedAreaId(String(a.id))}
              >
                <span>{a.icon}</span>
                <span>{a.name}</span>
              </button>
            ))}
          </div>

          <select
            className="modal-input tasks-goal-filter"
            value={selectedGoalId}
            onChange={(e) => setSelectedGoalId(e.target.value)}
          >
            <option value="all">🎯 Tất cả mục tiêu</option>
            {goals.map((g) => (
              <option key={g.id} value={String(g.id)}>
                🎯 {g.title}
              </option>
            ))}
          </select>
        </div>

        {/* Giới hạn WIP kiểu Lunatask cho Must */}
        {todayMustPendingCount > 3 && (
          <div className="wip-warning-banner">
            <AlertTriangle size={15} />
            <span>
              Bạn đang có <strong>{todayMustPendingCount} việc MUST</strong> chưa xong. Mẹo chống quá tải: chỉ nên giữ tối đa <strong>3 việc MUST</strong> mỗi ngày, hạ bớt các việc khác xuống <em>Should</em> hoặc <em>Want</em>.
            </span>
          </div>
        )}
      </section>

      {/* ==================== TAB 1: DANH SÁCH MUST / SHOULD / WANT ==================== */}
      {subTab === 'list' && (
        <section className="planner-section">
          <form className="task-add-bar" onSubmit={handleAddTask}>
            <input
              type="text"
              className="modal-input"
              placeholder="Thêm công việc mới (vd: Giải 2 bài pwnable stack, Ôn Đại số)..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <select
              className="modal-input"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
            >
              <option value="must">🔴 Must</option>
              <option value="should">🔵 Should</option>
              <option value="want">🟢 Want</option>
            </select>
            <select
              className="modal-input"
              value={newQuad}
              onChange={(e) => setNewQuad(e.target.value as EisenhowerQuad)}
            >
              <option value="q1">Q1 · Làm ngay</option>
              <option value="q2">Q2 · Lên lịch</option>
              <option value="q3">Q3 · Xử lý nhanh</option>
              <option value="q4">Q4 · Để sau</option>
            </select>
            <input
              type="date"
              className="modal-input"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              title="Ngày thực hiện"
            />
            <select
              className="modal-input"
              value={newDuration}
              onChange={(e) => setNewDuration(Number(e.target.value))}
              title="Thời lượng dự kiến"
            >
              <option value={15}>15p</option>
              <option value={30}>30p</option>
              <option value={45}>45p</option>
              <option value={60}>60p</option>
              <option value={90}>90p</option>
            </select>
            <select
              className="modal-input"
              value={newAreaId}
              onChange={(e) => setNewAreaId(e.target.value)}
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
              value={newGoalId}
              onChange={(e) => setNewGoalId(e.target.value)}
            >
              <option value="">Mục tiêu...</option>
              {goals.map((g) => (
                <option key={g.id} value={String(g.id)}>
                  🎯 {g.title}
                </option>
              ))}
            </select>
            <button type="submit" className="btn-next-pill">
              <Plus size={14} /> Thêm
            </button>
          </form>

          {/* Bộ lọc động kiểu TickTick */}
          <div className="quick-filter-pills">
            {(
              [
                ['today', 'Hôm nay'],
                ['must', 'Chỉ việc MUST'],
                ['unscheduled', 'Chưa lên lịch'],
                ['all', 'Tất cả chưa xong'],
                ['done', 'Đã hoàn thành'],
              ] as Array<[QuickFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`cal-btn ${quickFilter === key ? 'primary' : ''}`}
                onClick={() => setQuickFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredListTasks.length === 0 ? (
            <p className="muted-hint" style={{ padding: '16px 4px' }}>
              Không có công việc nào trong bộ lọc này. Bạn có thể thêm ở ô phía trên hoặc nhấn <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> bất cứ lúc nào.
            </p>
          ) : (
            <div className="tasks-list-stack">
              {filteredListTasks.map((task) => {
                const pMeta = PRIORITY_META[task.priority] || PRIORITY_META.should;
                const qMeta = EISENHOWER_META[task.eisenhower] || EISENHOWER_META.q2;
                const area = task.areaId ? areaMap.get(task.areaId) : null;
                const goal = task.goalId ? goalMap.get(task.goalId) : null;

                return (
                  <div
                    key={task.id}
                    className={`task-row-card ${
                      task.status === 'done' ? 'is-done' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className={`habit-check-btn ${
                        task.status === 'done' ? 'checked' : ''
                      }`}
                      onClick={() => void toggleTaskDone(task)}
                      title="Đánh dấu hoàn thành"
                    >
                      {task.status === 'done' && <Check size={13} />}
                    </button>

                    <div className="task-row-main">
                      <div className="task-row-title-line">
                        <strong
                          className={task.status === 'done' ? 'todo-done' : ''}
                        >
                          {task.title}
                        </strong>
                        <span
                          className="task-priority-badge"
                          style={{ color: pMeta.color, background: pMeta.bg }}
                        >
                          {pMeta.short}
                        </span>
                        <span className="task-quad-badge">{qMeta.badge}</span>
                        {task.githubUrl && (
                          <a
                            href={task.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="task-github-badge"
                            onClick={(e) => e.stopPropagation()}
                            title="Mở issue gốc trên GitHub"
                          >
                            <GitBranch size={10} /> {task.githubIssueId || 'GitHub'}
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </div>

                      <div className="task-row-meta">
                        {task.date && (
                          <span>
                            <Calendar size={11} /> {task.date}
                            {task.startTime ? ` · ${task.startTime}` : ''}
                          </span>
                        )}
                        <span>
                          <Clock size={11} /> {task.durationMin || 30}p
                        </span>
                        {(task.completedPomos || 0) > 0 && (
                          <span className="task-pomo-pill">
                            🍅 {task.completedPomos}/{task.estimatedPomos || 1}
                          </span>
                        )}
                        {area && (
                          <span
                            className="task-area-tag"
                            style={{ borderColor: area.color }}
                          >
                            {area.icon} {area.name}
                          </span>
                        )}
                        {goal && (
                          <span className="task-goal-tag">
                            <Target size={11} /> {goal.title}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="task-row-actions">
                      <select
                        className="task-mini-select"
                        value={task.priority}
                        onChange={(e) =>
                          void updateTaskField(task.id, {
                            priority: e.target.value as TaskPriority,
                          })
                        }
                        title="Đổi mức Must/Should/Want"
                      >
                        <option value="must">Must</option>
                        <option value="should">Should</option>
                        <option value="want">Want</option>
                      </select>

                      {task.status !== 'done' && (
                        <button
                          type="button"
                          className="plan-focus-btn"
                          onClick={() =>
                            startTaskFocus(task.title, {
                              taskId: task.id,
                              areaId: task.areaId,
                              goalId: task.goalId,
                            })
                          }
                          title="Bật đồng hồ Focus cho việc này (tự cộng Pomodoro)"
                        >
                          <Play size={11} /> Focus
                        </button>
                      )}

                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={() => void deleteTask(task.id)}
                        title="Xóa công việc"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 2: MA TRẬN EISENHOWER (4 Ô KÉO THẢ / 1 CHẠM MOBILE) ==================== */}
      {subTab === 'eisenhower' && (
        <>
          {isMobile && (
            <div className="mobile-quad-pills">
              {(['q1', 'q2', 'q3', 'q4'] as EisenhowerQuad[]).map((q) => {
                const cnt = scopedTasks.filter(
                  (t) => t.status !== 'done' && (t.eisenhower || 'q2') === q
                ).length;
                return (
                  <button
                    key={`mq-${q}`}
                    type="button"
                    className={`mobile-quad-pill ${mobileQuad === q ? 'active' : ''}`}
                    style={{
                      borderColor:
                        mobileQuad === q ? EISENHOWER_META[q].accent : undefined,
                      color:
                        mobileQuad === q ? EISENHOWER_META[q].accent : undefined,
                    }}
                    onClick={() => setMobileQuad(q)}
                  >
                    <strong>{q.toUpperCase()}</strong>
                    <span>{cnt}</span>
                  </button>
                );
              })}
            </div>
          )}
          <section className="eisenhower-grid">
          {((isMobile ? [mobileQuad] : ['q1', 'q2', 'q3', 'q4']) as EisenhowerQuad[]).map((quad) => {
            const meta = EISENHOWER_META[quad];
            const quadTasks = scopedTasks.filter(
              (t) => t.status !== 'done' && (t.eisenhower || 'q2') === quad
            );

            return (
              <div
                key={quad}
                className={`eisenhower-quad quad-${quad} ${
                  dragOverQuad === quad ? 'drag-over' : ''
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverQuad(quad);
                }}
                onDragLeave={() => setDragOverQuad(null)}
                onDrop={(e) => void handleDropToQuad(e, quad)}
              >
                <div className="eisenhower-quad-header">
                  <div>
                    <h3 style={{ color: meta.accent }}>{meta.title}</h3>
                    <span className="muted-hint" style={{ fontSize: 11.5 }}>
                      {meta.subtitle}
                    </span>
                  </div>
                  <span className="eisenhower-count">{quadTasks.length}</span>
                </div>

                <div className="eisenhower-list">
                  {quadTasks.length === 0 ? (
                    <div className="eisenhower-empty">
                      Kéo việc thả vào đây hoặc thêm nhanh bên dưới
                    </div>
                  ) : (
                    quadTasks.map((t) => {
                      const area = t.areaId ? areaMap.get(t.areaId) : null;
                      return (
                        <div
                          key={t.id}
                          draggable
                          onDragStart={(e) => handleTaskDragStart(e, t.id)}
                          className="eisenhower-item"
                        >
                          <button
                            type="button"
                            className="habit-check-btn"
                            onClick={() => void toggleTaskDone(t)}
                            title="Hoàn thành"
                          />
                          <div className="eisenhower-item-body">
                            <span className="eisenhower-item-title">
                              {t.title}
                            </span>
                            <div className="eisenhower-item-sub">
                              {t.date && <span>{t.date}</span>}
                              {area && (
                                <span>
                                  {area.icon} {area.name}
                                </span>
                              )}
                            </div>
                          </div>
                          {isMobile && (
                            <select
                              className="task-mini-select"
                              value={t.eisenhower || 'q2'}
                              onChange={(e) =>
                                void updateTaskField(t.id, {
                                  eisenhower: e.target.value as EisenhowerQuad,
                                })
                              }
                              aria-label="Chuyển ô Eisenhower"
                            >
                              <option value="q1">Q1</option>
                              <option value="q2">Q2</option>
                              <option value="q3">Q3</option>
                              <option value="q4">Q4</option>
                            </select>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() =>
                              startTaskFocus(t.title, {
                                taskId: t.id,
                                areaId: t.areaId,
                                goalId: t.goalId,
                              })
                            }
                            title="Tập trung ngay"
                          >
                            <Play size={13} />
                          </button>
                          <button
                            type="button"
                            className="todo-del-btn"
                            onClick={() => void deleteTask(t.id)}
                            title="Xóa"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  className="eisenhower-add-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleQuickAddInQuad(quad);
                  }}
                >
                  <input
                    type="text"
                    className="todo-add-input"
                    placeholder={`+ Thêm việc vào ${quad.toUpperCase()} (Enter)...`}
                    value={quadInputs[quad]}
                    onChange={(e) =>
                      setQuadInputs((prev) => ({
                        ...prev,
                        [quad]: e.target.value,
                      }))
                    }
                  />
                  <button type="submit" className="cal-btn todo-add-btn">
                    <Plus size={12} />
                  </button>
                </form>
              </div>
            );
          })}
          </section>
        </>
      )}

      {/* ==================== TAB 3: TIME BLOCKING (KÉO THẢ VÀO KHUNG GIỜ) ==================== */}
      {subTab === 'timeblock' && (
        <section className="timeblock-layout">
          {/* Cột trái: Việc chưa lên giờ & Thói quen (ẩn trên mobile, thay bằng Bottom Sheet + Xếp giờ) */}
          {!isMobile && (
          <aside className="planner-section timeblock-sidebar">
            <h3>Việc cần xếp khung giờ</h3>
            <p className="muted-hint" style={{ fontSize: 12, marginBottom: 10 }}>
              Kéo thả công việc hoặc thói quen sang khung giờ bên phải.
            </p>

            <div className="timeblock-pool">
              {unscheduledForTimeBlock.length === 0 ? (
                <div className="eisenhower-empty">
                  Tất cả việc đã được xếp giờ hoặc đã hoàn thành!
                </div>
              ) : (
                unscheduledForTimeBlock.map((t) => {
                  const pMeta = PRIORITY_META[t.priority] || PRIORITY_META.should;
                  return (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => handleTaskDragStart(e, t.id)}
                      className="tb-draggable-card"
                    >
                      <div className="tb-card-top">
                        <span
                          className="task-priority-badge"
                          style={{ color: pMeta.color, background: pMeta.bg }}
                        >
                          {pMeta.short}
                        </span>
                        <span className="muted-hint" style={{ fontSize: 11 }}>
                          {t.durationMin || 30}p
                        </span>
                      </div>
                      <strong>{t.title}</strong>
                    </div>
                  );
                })
              )}
            </div>

            {buildHabits.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h4 style={{ fontSize: 13, marginBottom: 8 }}>
                  <Flame size={13} style={{ verticalAlign: 'middle' }} /> Thói quen hôm nay
                </h4>
                <div className="timeblock-pool">
                  {buildHabits.map((h) => {
                    const done = (h.completedDates || []).includes(tbDate);
                    return (
                      <div
                        key={h.id}
                        draggable
                        onDragStart={(e) => {
                          if (h.id) {
                            e.dataTransfer.setData('text/habit-id', String(h.id));
                          }
                        }}
                        className={`tb-draggable-card habit ${done ? 'done' : ''}`}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <span>🔥 {h.name}</span>
                          <button
                            type="button"
                            className={`habit-check-btn ${done ? 'checked' : ''}`}
                            onClick={() => void toggleHabitToday(h)}
                            title="Tick thói quen"
                          >
                            {done && <Check size={12} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
          )}

          {/* Cột phải: Timeline 06:00 -> 23:00 */}
          <div className="planner-section timeblock-timeline-card">
            <div className="tb-date-header">
              <div>
                <h3>{formatReadableDate(tbDate)}</h3>
                <span className="muted-hint" style={{ fontSize: 12 }}>
                  {scheduledForDate.length} khối giờ đã lên lịch
                </span>
              </div>
              <div className="calendar-controls">
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => setTbDate(todayKey)}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => setTbDate((d) => shiftDateKey(d, -1))}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => setTbDate((d) => shiftDateKey(d, 1))}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>

            <div className="tb-hours-list">
              {HOURS.map((hour) => {
                const hourStr = `${String(hour).padStart(2, '0')}:00`;
                const slotTasks = scheduledForDate.filter((t) =>
                  (t.startTime || '').startsWith(`${String(hour).padStart(2, '0')}:`)
                );

                return (
                  <div
                    key={hour}
                    className={`tb-hour-row ${
                      dragOverSlot === hourStr ? 'drag-over' : ''
                    }`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverSlot(hourStr);
                    }}
                    onDragLeave={() => setDragOverSlot(null)}
                    onDrop={(e) => void handleDropToHour(e, hourStr)}
                  >
                    <div className="tb-hour-label">{hourStr}</div>
                    <div className="tb-hour-slot">
                      {slotTasks.map((t) => {
                        const area = t.areaId ? areaMap.get(t.areaId) : null;
                        return (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={(e) => handleTaskDragStart(e, t.id)}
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
                                  className={
                                    t.status === 'done' ? 'todo-done' : ''
                                  }
                                >
                                  {t.title}
                                </strong>
                                <div className="tb-block-sub">
                                  <span>{t.startTime}</span>
                                  <span>· {t.durationMin || 30} phút</span>
                                  {area && (
                                    <span>
                                      · {area.icon} {area.name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="tb-block-actions">
                              <select
                                className="task-mini-select"
                                value={t.durationMin || 30}
                                onChange={(e) =>
                                  void updateTaskField(t.id, {
                                    durationMin: Number(e.target.value),
                                  })
                                }
                              >
                                <option value={30}>30p</option>
                                <option value={45}>45p</option>
                                <option value={60}>60p</option>
                                <option value={90}>90p</option>
                                <option value={120}>120p</option>
                              </select>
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
                              <button
                                type="button"
                                className="todo-del-btn"
                                onClick={() =>
                                  void updateTaskField(t.id, {
                                    startTime: undefined,
                                  })
                                }
                                title="Gỡ khỏi khung giờ (trả về danh sách)"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {isMobile && (
                        <button
                          type="button"
                          className="mobile-tb-add-slot-btn"
                          onClick={() => setMobileSlotPickerHour(hourStr)}
                        >
                          <Plus size={12} /> Xếp việc vào {hourStr}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Sheet chọn việc/thói quen để xếp vào khung giờ trên mobile */}
          {isMobile && mobileSlotPickerHour && (
            <div
              className="mobile-sheet-backdrop"
              onClick={() => setMobileSlotPickerHour(null)}
            >
              <div
                className="mobile-sheet-panel"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mobile-sheet-handle" />
                <div className="mobile-sheet-header">
                  <strong>Xếp lịch lúc {mobileSlotPickerHour} ({tbDate})</strong>
                  <button
                    type="button"
                    className="mobile-top-icon-btn"
                    onClick={() => setMobileSlotPickerHour(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="mobile-sheet-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="mobile-doc-group-label">Công việc chưa xếp giờ</div>
                  {unscheduledForTimeBlock.length === 0 ? (
                    <p className="muted-hint" style={{ fontSize: 13 }}>
                      Không còn công việc nào chưa xếp giờ.
                    </p>
                  ) : (
                    unscheduledForTimeBlock.map((t) => (
                      <button
                        key={`mslot-${t.id}`}
                        type="button"
                        className="mobile-slot-pick-item"
                        onClick={async () => {
                          await updateTaskField(t.id, {
                            date: tbDate,
                            startTime: mobileSlotPickerHour,
                          });
                          setMobileSlotPickerHour(null);
                        }}
                      >
                        <strong>{t.title}</strong>
                        <span className="muted-hint">{t.durationMin || 30}p</span>
                      </button>
                    ))
                  )}

                  {buildHabits.length > 0 && (
                    <>
                      <div className="mobile-doc-group-label" style={{ marginTop: 6 }}>
                        Thói quen hôm nay
                      </div>
                      {buildHabits.map((h) => (
                        <button
                          key={`mhab-${h.id}`}
                          type="button"
                          className="mobile-slot-pick-item"
                          onClick={async () => {
                            await db.tasks.add({
                              title: `🔥 ${h.name}`,
                              date: tbDate,
                              startTime: mobileSlotPickerHour,
                              durationMin: 30,
                              priority: 'should',
                              eisenhower: 'q2',
                              status: 'todo',
                              areaId: h.areaId ?? null,
                              goalId: h.goalId ?? null,
                              estimatedPomos: 1,
                              completedPomos: 0,
                              updatedAt: Date.now(),
                            });
                            setMobileSlotPickerHour(null);
                          }}
                        >
                          <strong>🔥 {h.name}</strong>
                          <span className="muted-hint">30p</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 4: ĐỒNG BỘ GITHUB ISSUES ==================== */}
      {subTab === 'github' && (
        <section className="planner-section github-sync-section">
          <div className="section-header-row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>
                <GitBranch size={18} /> Kéo GitHub Issues vào danh sách công việc
              </h2>
              <p className="muted-hint" style={{ fontSize: 12.5, marginTop: 2 }}>
                Repo công khai đọc trực tiếp không cần token. Repo riêng tư dùng Fine-grained PAT (chỉ cấp quyền đọc Issues) được mã hóa E2EE bằng PIN.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-next-pill"
                disabled={ghLoading}
                onClick={() => void handleFetchGitHubIssues()}
              >
                {ghLoading ? <Loader2 size={14} /> : <RefreshCw size={14} />}
                <span>{ghLoading ? 'Đang tải...' : 'Tải Issues mới nhất'}</span>
              </button>
              {ghIssues.length > 0 && (
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => void handleImportAllIssues()}
                >
                  <Download size={14} /> Kéo tất cả chưa có
                </button>
              )}
            </div>
          </div>

          {/* Quản lý danh sách repo */}
          <form className="inline-add-form" onSubmit={handleAddGhRepo}>
            <input
              type="text"
              className="modal-input"
              placeholder="Thêm repo (vd: nobeone21122006-max/local-notion-app hoặc dán link GitHub)..."
              value={ghRepoInput}
              onChange={(e) => setGhRepoInput(e.target.value)}
            />
            <button type="submit" className="cal-btn primary">
              <Plus size={14} /> Thêm repo
            </button>
          </form>

          <div className="area-pills-row" style={{ marginBottom: 14 }}>
            {ghRepos.map((repo) => (
              <span key={repo} className="area-pill active">
                <GitBranch size={12} /> {repo}
                <button
                  type="button"
                  className="todo-del-btn"
                  onClick={() => handleRemoveGhRepo(repo)}
                  title="Gỡ repo"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>

          {/* Tùy chọn GitHub Token mã hóa E2EE cho repo riêng tư */}
          <div className="gh-token-box">
            <div className="notion-prop-label" style={{ marginBottom: 6 }}>
              <Lock size={13} /> GitHub Token (tùy chọn — chỉ cần cho repo Private hoặc tránh giới hạn 60 req/giờ)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                type="password"
                className="modal-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder={
                  ghHasSavedToken
                    ? '✓ Đã lưu Token mã hóa E2EE (nhập mới nếu muốn thay thế)...'
                    : 'Dán github_pat_... (dùng tạm trong phiên hoặc bấm Lưu mã hóa PIN)'
                }
                value={ghTokenInput}
                onChange={(e) => setGhTokenInput(e.target.value)}
              />
              <button
                type="button"
                className="cal-btn"
                disabled={!ghTokenInput.trim()}
                onClick={() => void handleSaveGhTokenEncrypted()}
                title="Mã hóa AES-GCM bằng Privacy PIN và lưu cục bộ"
              >
                <Lock size={13} /> Lưu mã hóa PIN
              </button>
              {ghHasSavedToken && (
                <button
                  type="button"
                  className="cal-btn"
                  onClick={handleClearGhToken}
                >
                  Xóa Token
                </button>
              )}
            </div>
          </div>

          {ghError && (
            <div className="wip-warning-banner" style={{ marginTop: 12 }}>
              <AlertTriangle size={15} />
              <span>{ghError}</span>
            </div>
          )}

          {ghNotice && (
            <div className="gh-notice-banner">{ghNotice}</div>
          )}

          {/* Danh sách Issues tải về */}
          {ghIssues.length > 0 && (
            <div className="tasks-list-stack" style={{ marginTop: 14 }}>
              {ghIssues.map((issue) => {
                const alreadyImported = importedIssueKeys.has(issue.key);
                return (
                  <div key={issue.key} className="task-row-card">
                    <div className="task-row-main">
                      <div className="task-row-title-line">
                        <span className="task-github-badge">
                          <GitBranch size={10} /> {issue.repo}#{issue.number}
                        </span>
                        <strong>{issue.title}</strong>
                        {issue.labels.map((lb) => (
                          <span key={lb} className="task-quad-badge">
                            {lb}
                          </span>
                        ))}
                      </div>
                      {issue.bodyPreview && (
                        <div className="muted-hint" style={{ fontSize: 12 }}>
                          {issue.bodyPreview}
                        </div>
                      )}
                    </div>

                    <div className="task-row-actions">
                      <a
                        href={issue.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-btn"
                        title="Xem trên GitHub"
                      >
                        <ExternalLink size={14} />
                      </a>
                      {alreadyImported ? (
                        <span className="inbox-promoted-tag">Đã kéo vào Việc</span>
                      ) : (
                        <button
                          type="button"
                          className="btn-next-pill"
                          onClick={() => void handleImportSingleIssue(issue)}
                        >
                          <Download size={12} /> Kéo vào Việc
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
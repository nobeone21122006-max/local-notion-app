// src/components/InsightsView.tsx
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Timer,
  CheckSquare,
  Moon,
  Flame,
  Target,
  Sparkles,
  Activity,
} from 'lucide-react';
import { db, formatDateToKey, MOOD_META } from '../db';
import { calculateStreak } from './PlannerView';

function getPastDates(daysCount: number): string[] {
  const result: string[] = [];
  const today = new Date();
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    result.push(formatDateToKey(d));
  }
  return result;
}

function formatDayShort(dateKey: string): string {
  const parts = dateKey.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateKey;
}

export function InsightsView() {
  const journals = useLiveQuery(() => db.journals.toArray()) ?? [];
  const focusSessions = useLiveQuery(() => db.focusSessions.toArray()) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray()) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray()) ?? [];
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];

  // 1. KPI Tổng hợp 7 ngày & 30 ngày
  const kpis = useMemo(() => {
    const now = Date.now();
    const ms7 = 7 * 24 * 60 * 60 * 1000;
    const ms30 = 30 * 24 * 60 * 60 * 1000;

    const focusMin7 = Math.round(
      focusSessions
        .filter((s) => now - s.startedAt <= ms7)
        .reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
    );
    const focusMin30 = Math.round(
      focusSessions
        .filter((s) => now - s.startedAt <= ms30)
        .reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
    );

    const totalTasks = tasks.length;
    const doneTasks = tasks.filter((t) => t.status === 'done').length;
    const taskRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    const recentJournals = journals.filter((j) => {
      const [y, m, d] = j.date.split('-').map(Number);
      const t = new Date(y, (m || 1) - 1, d || 1).getTime();
      return now - t <= ms30;
    });
    const avgSleep =
      recentJournals.length > 0
        ? Number(
            (
              recentJournals.reduce((a, j) => a + (Number(j.sleepHours) || 0), 0) /
              recentJournals.length
            ).toFixed(1)
          )
        : 0;
    const avgEnergy =
      recentJournals.length > 0
        ? Number(
            (
              recentJournals.reduce((a, j) => a + (j.energy ?? 3), 0) /
              recentJournals.length
            ).toFixed(1)
          )
        : 0;

    const activeDates = new Set<string>();
    habits.forEach((h) => (h.completedDates || []).forEach((d) => activeDates.add(d)));
    journals.forEach((j) => activeDates.add(j.date));
    const currentStreak = calculateStreak(Array.from(activeDates));

    return {
      focusMin7,
      focusMin30,
      doneTasks,
      totalTasks,
      taskRate,
      avgSleep,
      avgEnergy,
      currentStreak,
    };
  }, [focusSessions, tasks, journals, habits]);

  // 2. Dữ liệu 14 ngày gần nhất: Giấc ngủ ↔ Năng lượng & Stress
  const last14Days = useMemo(() => {
    const keys = getPastDates(14);
    const map = new Map(journals.map((j) => [j.date, j]));
    return keys.map((dateKey) => {
      const entry = map.get(dateKey);
      return {
        dateKey,
        label: formatDayShort(dateKey),
        hasEntry: Boolean(entry),
        sleep: entry ? Math.min(12, Math.max(0, Number(entry.sleepHours) || 0)) : 0,
        energy: entry ? entry.energy ?? 3 : null,
        stress: entry ? entry.stress ?? 2 : null,
        moodEmoji: entry
          ? (MOOD_META[entry.mood] ?? MOOD_META.neutral).emoji
          : '',
      };
    });
  }, [journals]);

  // Tự động rút nhận xét tương quan giấc ngủ ↔ năng lượng
  const sleepCorrelationInsight = useMemo(() => {
    const valid = journals.filter((j) => Number(j.sleepHours) > 0);
    if (valid.length < 3) {
      return 'Ghi nhật ký ít nhất 3 ngày (kèm số giờ ngủ và mức năng lượng) để hệ thống phân tích tương quan giấc ngủ của bạn.';
    }
    const wellSlept = valid.filter((j) => j.sleepHours >= 7);
    const shortSlept = valid.filter((j) => j.sleepHours < 7);
    if (wellSlept.length === 0 || shortSlept.length === 0) {
      const avgS = (
        valid.reduce((a, j) => a + j.sleepHours, 0) / valid.length
      ).toFixed(1);
      return `Trung bình bạn ngủ ${avgS} giờ/ngày qua ${valid.length} ngày ghi chép.`;
    }
    const avgEnWell =
      wellSlept.reduce((a, j) => a + (j.energy ?? 3), 0) / wellSlept.length;
    const avgEnShort =
      shortSlept.reduce((a, j) => a + (j.energy ?? 3), 0) / shortSlept.length;
    const diff = Number((avgEnWell - avgEnShort).toFixed(1));
    if (diff > 0.2) {
      return `Những ngày ngủ ≥ 7 tiếng, mức năng lượng trung bình của bạn đạt ${avgEnWell.toFixed(1)}/5 — cao hơn +${diff} điểm so với ngày ngủ thiếu (${avgEnShort.toFixed(1)}/5).`;
    }
    return `Năng lượng trung bình ngày ngủ ≥ 7h là ${avgEnWell.toFixed(1)}/5 so với ${avgEnShort.toFixed(1)}/5 ở ngày ngủ < 7h.`;
  }, [journals]);

  // 3. Phân bổ Deep Work & Công việc theo Life Areas
  const areaBreakdown = useMemo(() => {
    const rows = areas.map((area) => {
      const areaFocusMin = Math.round(
        focusSessions
          .filter((s) => s.areaId === area.id)
          .reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
      );
      const areaTasks = tasks.filter((t) => t.areaId === area.id);
      const areaDoneTasks = areaTasks.filter((t) => t.status === 'done').length;
      const areaGoals = goals.filter((g) => g.areaId === area.id).length;
      return {
        id: area.id || 0,
        name: area.name,
        icon: area.icon,
        color: area.color,
        focusMin: areaFocusMin,
        doneTasks: areaDoneTasks,
        totalTasks: areaTasks.length,
        goalsCount: areaGoals,
      };
    });

    const unassignedFocusMin = Math.round(
      focusSessions
        .filter((s) => !s.areaId)
        .reduce((acc, s) => acc + (s.durationSec || 0), 0) / 60
    );
    const unassignedTasks = tasks.filter((t) => !t.areaId);
    if (unassignedFocusMin > 0 || unassignedTasks.length > 0) {
      rows.push({
        id: -1,
        name: 'Chưa gắn mảng',
        icon: '📌',
        color: '#94a3b8',
        focusMin: unassignedFocusMin,
        doneTasks: unassignedTasks.filter((t) => t.status === 'done').length,
        totalTasks: unassignedTasks.length,
        goalsCount: goals.filter((g) => !g.areaId).length,
      });
    }

    const maxFocus = Math.max(1, ...rows.map((r) => r.focusMin));
    return { rows, maxFocus };
  }, [areas, focusSessions, tasks, goals]);

  // 4. Bản đồ nhiệt hoạt động 12 tuần (84 ngày)
  const heatmapDays = useMemo(() => {
    const keys = getPastDates(84);
    const scoreMap: Record<string, number> = {};

    for (const j of journals) {
      scoreMap[j.date] = (scoreMap[j.date] || 0) + 1;
    }
    for (const h of habits) {
      for (const d of h.completedDates || []) {
        scoreMap[d] = (scoreMap[d] || 0) + 1;
      }
    }
    for (const s of focusSessions) {
      const k = formatDateToKey(new Date(s.startedAt));
      scoreMap[k] = (scoreMap[k] || 0) + 2;
    }
    for (const t of tasks) {
      if (t.status === 'done' && t.date) {
        scoreMap[t.date] = (scoreMap[t.date] || 0) + 1;
      }
    }

    return keys.map((dateKey) => {
      const score = scoreMap[dateKey] || 0;
      const level = score === 0 ? 0 : score <= 1 ? 1 : score <= 3 ? 2 : score <= 5 ? 3 : 4;
      return { dateKey, score, level };
    });
  }, [journals, habits, focusSessions, tasks]);

  // Tính tọa độ polyline SVG cho Energy & Stress (14 ngày)
  const chartW = 640;
  const chartH = 210;
  const padL = 34;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const colW = plotW / 14;

  const energyPoints = last14Days
    .map((d, idx) => {
      if (d.energy === null) return null;
      const x = padL + idx * colW + colW / 2;
      const y = padT + plotH - ((d.energy - 1) / 4) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');

  const stressPoints = last14Days
    .map((d, idx) => {
      if (d.stress === null) return null;
      const x = padL + idx * colW + colW / 2;
      const y = padT + plotH - ((d.stress - 1) / 4) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');

  return (
    <div className="planner-wrapper">
      {/* Header */}
      <section className="planner-section">
        <div className="tasks-top-row">
          <div>
            <h1 className="tasks-page-title">
              <BarChart3 size={22} /> Thống kê tổng hợp (Unified Insights)
            </h1>
            <p className="muted-hint">
              Phân tích mối liên hệ giữa giấc ngủ, năng lượng, giờ Deep Work và tiến độ mục tiêu từ toàn bộ dữ liệu của bạn.
            </p>
          </div>
        </div>

        {/* 4 thẻ KPI */}
        <div className="insights-kpi-grid">
          <div className="insights-kpi-card">
            <span className="kpi-label">
              <Timer size={14} color="#e46548" /> Deep Work (7 ngày)
            </span>
            <strong className="kpi-value">
              {(kpis.focusMin7 / 60).toFixed(1)} giờ
            </strong>
            <span className="kpi-sub">
              {kpis.focusMin7} phút · 30 ngày: {(kpis.focusMin30 / 60).toFixed(1)}h
            </span>
          </div>

          <div className="insights-kpi-card">
            <span className="kpi-label">
              <CheckSquare size={14} color="#2563eb" /> Tỷ lệ hoàn thành việc
            </span>
            <strong className="kpi-value">{kpis.taskRate}%</strong>
            <span className="kpi-sub">
              {kpis.doneTasks}/{kpis.totalTasks} công việc đã xong
            </span>
          </div>

          <div className="insights-kpi-card">
            <span className="kpi-label">
              <Flame size={14} color="#d97706" /> Chuỗi giữ nhịp
            </span>
            <strong className="kpi-value">{kpis.currentStreak} ngày</strong>
            <span className="kpi-sub">
              {habits.length} thói quen · {journals.length} bài nhật ký
            </span>
          </div>

          <div className="insights-kpi-card">
            <span className="kpi-label">
              <Moon size={14} color="#7c3aed" /> Ngủ &amp; Năng lượng (30n)
            </span>
            <strong className="kpi-value">
              {kpis.avgSleep > 0 ? `${kpis.avgSleep}h` : '--'}
            </strong>
            <span className="kpi-sub">
              Năng lượng TB: {kpis.avgEnergy > 0 ? `${kpis.avgEnergy}/5` : '--'}
            </span>
          </div>
        </div>
      </section>

      {/* Biểu đồ 1: Giấc ngủ ↔ Năng lượng & Stress (14 ngày) */}
      <section className="planner-section">
        <div className="section-header-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h2>
            <Moon size={18} /> Tương quan Giấc ngủ ↔ Năng lượng &amp; Stress (14 ngày)
          </h2>
          <div className="insights-legend">
            <span>
              <i style={{ background: 'rgba(124, 58, 237, 0.35)' }} /> Giờ ngủ
            </span>
            <span>
              <i style={{ background: '#d97706' }} /> Năng lượng (1–5)
            </span>
            <span>
              <i style={{ background: '#dc2626' }} /> Stress (1–5)
            </span>
          </div>
        </div>

        <div className="insights-svg-wrap">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="insights-svg-chart"
            role="img"
            aria-label="Biểu đồ giấc ngủ và năng lượng 14 ngày"
          >
            {/* Lưới ngang tham chiếu 0h, 6h, 12h */}
            {[0, 6, 12].map((h) => {
              const y = padT + plotH - (h / 12) * plotH;
              return (
                <g key={h}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke="var(--border)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 6}
                    y={y + 4}
                    fontSize="10"
                    textAnchor="end"
                    fill="var(--text-muted)"
                  >
                    {h}h
                  </text>
                </g>
              );
            })}

            {/* Cột giờ ngủ + nhãn ngày + emoji mood */}
            {last14Days.map((d, idx) => {
              const barW = colW * 0.56;
              const x = padL + idx * colW + (colW - barW) / 2;
              const barH = (d.sleep / 12) * plotH;
              const y = padT + plotH - barH;
              return (
                <g key={d.dateKey}>
                  {d.sleep > 0 && (
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill="rgba(124, 58, 237, 0.32)"
                    >
                      <title>{`${d.dateKey}: Ngủ ${d.sleep}h · Năng lượng ${d.energy}/5 · Stress ${d.stress}/5`}</title>
                    </rect>
                  )}
                  {d.moodEmoji && (
                    <text
                      x={padL + idx * colW + colW / 2}
                      y={14}
                      fontSize="11"
                      textAnchor="middle"
                    >
                      {d.moodEmoji}
                    </text>
                  )}
                  <text
                    x={padL + idx * colW + colW / 2}
                    y={chartH - 12}
                    fontSize="9.5"
                    textAnchor="middle"
                    fill="var(--text-muted)"
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}

            {/* Đường Năng lượng */}
            {energyPoints && (
              <polyline
                fill="none"
                stroke="#d97706"
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={energyPoints}
              />
            )}

            {/* Đường Stress */}
            {stressPoints && (
              <polyline
                fill="none"
                stroke="#dc2626"
                strokeWidth="2"
                strokeDasharray="4 3"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={stressPoints}
              />
            )}

            {/* Chấm tròn trên đường Energy & Stress */}
            {last14Days.map((d, idx) => {
              const cx = padL + idx * colW + colW / 2;
              return (
                <g key={`pts-${d.dateKey}`}>
                  {d.energy !== null && (
                    <circle
                      cx={cx}
                      cy={padT + plotH - ((d.energy - 1) / 4) * plotH}
                      r={3.5}
                      fill="#d97706"
                    />
                  )}
                  {d.stress !== null && (
                    <circle
                      cx={cx}
                      cy={padT + plotH - ((d.stress - 1) / 4) * plotH}
                      r={3}
                      fill="#dc2626"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="insights-auto-note">
          <Sparkles size={15} color="var(--accent-coral)" />
          <span>{sleepCorrelationInsight}</span>
        </div>
      </section>

      {/* Lưới 2 cột: Phân bổ Life Areas & Heatmap 12 tuần */}
      <section className="insights-two-col">
        <div className="planner-section">
          <div className="section-header-row">
            <h2>
              <Target size={18} /> Đầu tư thời gian theo Mảng cuộc sống
            </h2>
          </div>

          {areaBreakdown.rows.length === 0 ? (
            <p className="muted-hint">Chưa có dữ liệu theo Mảng cuộc sống.</p>
          ) : (
            <div className="area-bars-stack">
              {areaBreakdown.rows.map((r) => {
                const pct = Math.round((r.focusMin / areaBreakdown.maxFocus) * 100);
                return (
                  <div key={r.id} className="area-bar-item">
                    <div className="area-bar-top">
                      <strong>
                        {r.icon} {r.name}
                      </strong>
                      <span className="muted-hint" style={{ fontSize: 12 }}>
                        {r.focusMin}p Focus · {r.doneTasks}/{r.totalTasks} việc ·{' '}
                        {r.goalsCount} mục tiêu
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.max(r.focusMin > 0 ? 6 : 0, pct)}%`,
                          background: r.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="planner-section">
          <div className="section-header-row">
            <h2>
              <Activity size={18} /> Bản đồ nhiệt hoạt động (12 tuần)
            </h2>
          </div>

          <div className="heatmap-grid">
            {heatmapDays.map((cell) => (
              <div
                key={cell.dateKey}
                className={`heatmap-cell lv-${cell.level}`}
                title={`${cell.dateKey}: ${cell.score} điểm hoạt động`}
              />
            ))}
          </div>

          <div className="heatmap-legend">
            <span>Ít</span>
            <span className="heatmap-cell lv-0" />
            <span className="heatmap-cell lv-1" />
            <span className="heatmap-cell lv-2" />
            <span className="heatmap-cell lv-3" />
            <span className="heatmap-cell lv-4" />
            <span>Nhiều</span>
          </div>
        </div>
      </section>

      {/* Bảng tổng hợp Tiến độ Mục tiêu */}
      {goals.length > 0 && (
        <section className="planner-section">
          <div className="section-header-row">
            <h2>
              <Target size={18} /> Bảng sức khỏe Mục tiêu
            </h2>
          </div>
          <div className="habit-table-wrap">
            <table className="habit-table">
              <thead>
                <tr>
                  <th>Mục tiêu</th>
                  <th>Tiến độ</th>
                  <th>Công việc liên kết</th>
                  <th>Phút Focus đóng góp</th>
                </tr>
              </thead>
              <tbody>
                {goals.map((g) => {
                  const pct =
                    g.targetValue > 0
                      ? Math.min(100, Math.round((g.currentValue / g.targetValue) * 100))
                      : 0;
                  const gTasks = tasks.filter((t) => t.goalId === g.id);
                  const gDone = gTasks.filter((t) => t.status === 'done').length;
                  const gMin = Math.round(
                    focusSessions
                      .filter((s) => s.goalId === g.id)
                      .reduce((a, s) => a + (s.durationSec || 0), 0) / 60
                  );
                  return (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.title}</strong>
                      </td>
                      <td>
                        {pct}% ({g.currentValue}/{g.targetValue} {g.unit})
                      </td>
                      <td>
                        {gDone}/{gTasks.length} việc
                      </td>
                      <td>{gMin} phút</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

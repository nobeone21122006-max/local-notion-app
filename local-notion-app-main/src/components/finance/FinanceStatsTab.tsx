import React, { useMemo } from 'react';
import { BarChart3, PiggyBank } from 'lucide-react';
import type { FinanceCategory, FinanceTransaction } from '../../db';
import {
  formatMonthLabel,
  formatVnd,
  getDaysInMonth,
  sanitizeVnd,
  type FinanceMonthMetrics,
} from '../../utils/financeUtils';

interface FinanceStatsTabProps {
  monthKey: string;
  monthTxs: FinanceTransaction[];
  categories: FinanceCategory[];
  metrics: FinanceMonthMetrics;
  hideAmounts: boolean;
}

export function FinanceStatsTab({
  monthKey,
  monthTxs,
  categories,
  metrics,
  hideAmounts,
}: FinanceStatsTabProps) {
  const activeExpenses = useMemo(
    () => monthTxs.filter((tx) => !tx.deletedAt && tx.type === 'expense'),
    [monthTxs]
  );

  // 1. Phân bổ chi tiêu theo Danh mục cho Donut SVG thuần (0 KB dependency)
  const categoryBreakdown = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const totals = new Map<string, number>();

    for (const tx of activeExpenses) {
      const amt = sanitizeVnd(tx.amount);
      totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + amt);
    }

    const totalExp = Math.max(
      0,
      Array.from(totals.values()).reduce((a, b) => a + b, 0)
    );

    const rows = Array.from(totals.entries())
      .map(([catId, amount]) => {
        const cat = catMap.get(catId);
        const pct = totalExp > 0 ? Math.round((amount / totalExp) * 100) : 0;
        return {
          catId,
          name: cat?.name || 'Khác',
          icon: cat?.icon || '📦',
          color: cat?.color || '#64748b',
          amount,
          pct,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return { rows, totalExp };
  }, [activeExpenses, categories]);

  // 2. Chi tiêu theo ngày trong tháng (Bar chart SVG thuần)
  const dailyBars = useMemo(() => {
    const totalDays = Math.max(1, getDaysInMonth(monthKey));
    const map = new Map<number, number>();
    for (const tx of activeExpenses) {
      const dayNum = Number(tx.date.slice(8, 10));
      if (Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= totalDays) {
        map.set(dayNum, (map.get(dayNum) ?? 0) + sanitizeVnd(tx.amount));
      }
    }
    const items = Array.from({ length: totalDays }, (_, idx) => ({
      day: idx + 1,
      amount: map.get(idx + 1) ?? 0,
    }));
    const maxAmount = Math.max(1, ...items.map((i) => i.amount));
    return { items, maxAmount, totalDays };
  }, [activeExpenses, monthKey]);

  // Tính các cung tròn stroke-dasharray cho Donut SVG
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let cumulativeFraction = 0;

  const sinkingPct =
    metrics.sinkingLimit > 0
      ? Math.min(100, Math.round((metrics.sinkingSpent / metrics.sinkingLimit) * 100))
      : 0;

  return (
    <div className="fin-stats-stack">
      {/* 1. Khung Heo đất (Sinking Fund) — mức cơ bản Đợt 1 */}
      <section className="fin-card fin-piggy-card">
        <div className="fin-section-head">
          <div>
            <h3>
              <PiggyBank size={16} /> Quỹ Tích lũy / Heo đất ({formatMonthLabel(monthKey)})
            </h3>
            <p className="fin-muted-sub">
              Theo dõi tiến độ giỏ Tích lũy tháng này. Đợt 2 sẽ bổ sung nhiều hũ Heo đất ảo &amp; Sổ Vay/Mượn chi tiết.
            </p>
          </div>
          <span className="fin-meta-pill">Đợt 1 · Cơ bản</span>
        </div>

        <div className="fin-piggy-summary">
          <div>
            <span className="fin-card-eyebrow">Đã tích lũy tháng này</span>
            <div className="fin-piggy-amount">
              {formatVnd(metrics.sinkingSpent, { hide: hideAmounts })}
              <span className="fin-piggy-target">
                {' '}
                / {formatVnd(metrics.sinkingLimit, { hide: hideAmounts })}
              </span>
            </div>
          </div>
          <strong className="fin-piggy-pct">{sinkingPct}%</strong>
        </div>

        <div className="fin-bar-track">
          <div
            className="fin-bar-fill"
            style={{ width: `${sinkingPct}%`, backgroundColor: '#8b5cf6' }}
          />
        </div>
      </section>

      {/* 2. Biểu đồ Donut phân bổ danh mục + Biểu đồ cột chi tiêu theo ngày */}
      <div className="fin-stats-grid">
        <section className="fin-card">
          <div className="fin-section-head">
            <h3>
              <BarChart3 size={15} /> Phân bổ chi tiêu theo danh mục
            </h3>
          </div>

          {categoryBreakdown.rows.length === 0 ? (
            <div className="fin-empty-hint">
              Chưa có khoản chi nào trong {formatMonthLabel(monthKey)} để hiển thị biểu đồ.
            </div>
          ) : (
            <div className="fin-donut-layout">
              <svg
                viewBox="0 0 160 160"
                className="fin-donut-svg"
                role="img"
                aria-label="Biểu đồ tròn phân bổ chi tiêu"
              >
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="18"
                />
                {categoryBreakdown.rows.map((row) => {
                  const fraction =
                    categoryBreakdown.totalExp > 0
                      ? row.amount / categoryBreakdown.totalExp
                      : 0;
                  const dash = Math.max(0, fraction * circumference);
                  const offset = -cumulativeFraction * circumference;
                  cumulativeFraction += fraction;
                  return (
                    <circle
                      key={row.catId}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={row.color}
                      strokeWidth="18"
                      strokeDasharray={`${dash} ${circumference}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 80 80)"
                    >
                      <title>
                        {row.name}: {formatVnd(row.amount, { hide: hideAmounts })} ({row.pct}%)
                      </title>
                    </circle>
                  );
                })}
                <text
                  x="80"
                  y="76"
                  textAnchor="middle"
                  className="fin-donut-center-label"
                >
                  Tổng chi
                </text>
                <text
                  x="80"
                  y="94"
                  textAnchor="middle"
                  className="fin-donut-center-val"
                >
                  {hideAmounts
                    ? '••••'
                    : categoryBreakdown.totalExp >= 1_000_000
                    ? `${(categoryBreakdown.totalExp / 1_000_000).toFixed(1)}tr`
                    : `${Math.round(categoryBreakdown.totalExp / 1000)}k`}
                </text>
              </svg>

              <div className="fin-donut-legend">
                {categoryBreakdown.rows.slice(0, 7).map((row) => (
                  <div key={row.catId} className="fin-legend-row">
                    <span className="fin-legend-left">
                      <span
                        className="fin-dot"
                        style={{ backgroundColor: row.color }}
                      />
                      <span>
                        {row.icon} {row.name}
                      </span>
                    </span>
                    <span className="fin-legend-right">
                      <strong>{formatVnd(row.amount, { hide: hideAmounts })}</strong>
                      <span className="fin-meta-muted">({row.pct}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="fin-card">
          <div className="fin-section-head">
            <h3>Nhịp chi tiêu theo ngày ({formatMonthLabel(monthKey)})</h3>
          </div>

          <div className="fin-bar-chart-wrap">
            <svg
              viewBox="0 0 420 175"
              className="fin-daily-svg"
              role="img"
              aria-label="Biểu đồ cột chi tiêu theo ngày"
            >
              {dailyBars.items.map((item, idx) => {
                const slotW = 396 / dailyBars.totalDays;
                const barW = Math.max(4, slotW - 3);
                const x = 12 + idx * slotW;
                const ratio = item.amount / dailyBars.maxAmount;
                const h = item.amount > 0 ? Math.max(4, ratio * 130) : 2;
                const y = 144 - h;
                return (
                  <g key={item.day}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={2}
                      fill={
                        item.amount > 0 ? 'var(--accent-coral)' : 'var(--border)'
                      }
                      opacity={item.amount > 0 ? 0.9 : 0.45}
                    >
                      <title>
                        Ngày {item.day}: {formatVnd(item.amount, { hide: hideAmounts })}
                      </title>
                    </rect>
                    {(item.day === 1 ||
                      item.day === 10 ||
                      item.day === 20 ||
                      item.day === dailyBars.totalDays) && (
                      <text
                        x={x + barW / 2}
                        y={162}
                        textAnchor="middle"
                        className="fin-axis-label"
                      >
                        {item.day}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>
    </div>
  );
}

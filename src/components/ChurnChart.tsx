'use client';

import { useEffect, useState } from 'react';

interface ChurnSummary {
  totalCancelled: number;
  medianDaysToChurn: number;
  avgDaysToChurn: number;
  churnedInFirstWeek: number;
  churnedInFirstWeekPct: string;
  churnedInFirstMonth: number;
  churnedInFirstMonthPct: string;
}

interface BucketData {
  dayRange: string;
  days: number;
  count: number;
  percentage: number;
  cumulative: number;
}

interface DailyData {
  day: number;
  count: number;
  percentage: number;
}

interface ChurnData {
  summary: ChurnSummary;
  bucketData: BucketData[];
  dailyData: DailyData[];
}

export default function ChurnChart() {
  const [data, setData] = useState<ChurnData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch('/api/analytics/churn');
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch (err) {
        console.error('Failed to fetch churn data:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl animate-pulse">
        <div className="h-6 bg-slate-800 rounded w-48 mb-4"></div>
        <div className="h-64 bg-slate-800 rounded"></div>
      </div>
    );
  }

  if (!data || data.summary.totalCancelled === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h3 className="text-xl font-bold text-white mb-4">Churn Analysis</h3>
        <p className="text-slate-400">
          Not enough cancellation data yet. Chart will populate as more
          customers cancel.
        </p>
      </div>
    );
  }

  // Use bucket data for the main visualization
  const chartData = data.bucketData;
  const maxPct = Math.max(...chartData.map((d) => d.percentage), 1);

  // SVG dimensions
  const width = 600;
  const height = 200;
  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Create smooth curve path
  const points = chartData.map((d, i) => {
    const x = padding.left + (i / (chartData.length - 1)) * chartWidth;
    const y = padding.top + chartHeight - (d.percentage / maxPct) * chartHeight;
    return { x, y, data: d };
  });

  // Create area path (smooth curve with bezier)
  const createSmoothPath = (pts: typeof points, closed = false) => {
    if (pts.length < 2) return '';
    
    let path = `M ${pts[0].x} ${pts[0].y}`;
    
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const cpx = (prev.x + curr.x) / 2;
      path += ` Q ${prev.x + (curr.x - prev.x) * 0.5} ${prev.y}, ${cpx} ${(prev.y + curr.y) / 2}`;
      path += ` Q ${cpx + (curr.x - cpx) * 0.5} ${curr.y}, ${curr.x} ${curr.y}`;
    }
    
    if (closed) {
      path += ` L ${pts[pts.length - 1].x} ${padding.top + chartHeight}`;
      path += ` L ${pts[0].x} ${padding.top + chartHeight} Z`;
    }
    
    return path;
  };

  const linePath = createSmoothPath(points);
  const areaPath = createSmoothPath(points, true);

  // Y-axis ticks
  const yTicks = [0, 25, 50, 75, 100].map((pct) => ({
    value: pct,
    y: padding.top + chartHeight - (pct / 100) * (maxPct > 50 ? 1 : maxPct / 50) * chartHeight,
    label: `${Math.round((pct / 100) * maxPct)}%`,
  }));

  return (
    <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
      <div className="mb-6">
        <h3 className="text-xl font-bold text-white">
          Churn Curve - When Do Customers Cancel?
        </h3>
        <p className="text-slate-400 text-sm mt-1">
          Percentage of total cancellations by time after signup
        </p>
      </div>

      {/* Key Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-800/50 rounded-lg p-4 text-center">
          <p className="text-slate-400 text-xs uppercase tracking-wide">
            Total Churned
          </p>
          <p className="text-2xl font-bold text-white mt-1">
            {data.summary.totalCancelled}
          </p>
        </div>
        <div className="bg-slate-800/50 rounded-lg p-4 text-center">
          <p className="text-slate-400 text-xs uppercase tracking-wide">
            Median Days
          </p>
          <p className="text-2xl font-bold text-orange-400 mt-1">
            {data.summary.medianDaysToChurn}
          </p>
        </div>
        <div className="bg-red-900/30 border border-red-800/50 rounded-lg p-4 text-center">
          <p className="text-red-300 text-xs uppercase tracking-wide">
            First 7 Days
          </p>
          <p className="text-2xl font-bold text-red-400 mt-1">
            {data.summary.churnedInFirstWeekPct}%
          </p>
        </div>
        <div className="bg-amber-900/30 border border-amber-800/50 rounded-lg p-4 text-center">
          <p className="text-amber-300 text-xs uppercase tracking-wide">
            First 30 Days
          </p>
          <p className="text-2xl font-bold text-amber-400 mt-1">
            {data.summary.churnedInFirstMonthPct}%
          </p>
        </div>
      </div>

      {/* SVG Chart */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[400px]"
          style={{ maxHeight: '250px' }}
        >
          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => (
            <line
              key={i}
              x1={padding.left}
              y1={padding.top + chartHeight * (1 - pct)}
              x2={width - padding.right}
              y2={padding.top + chartHeight * (1 - pct)}
              stroke="#334155"
              strokeWidth="1"
              strokeDasharray={pct === 0 ? '0' : '4,4'}
            />
          ))}

          {/* Y-axis labels */}
          {[0, 0.5, 1].map((pct, i) => (
            <text
              key={i}
              x={padding.left - 8}
              y={padding.top + chartHeight * (1 - pct) + 4}
              textAnchor="end"
              className="fill-slate-500 text-[11px]"
            >
              {Math.round(pct * maxPct)}%
            </text>
          ))}

          {/* Area fill */}
          <path
            d={areaPath}
            fill="url(#churnGradient)"
            opacity="0.6"
          />

          {/* Line */}
          <path
            d={linePath}
            fill="none"
            stroke="#f97316"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data points with labels */}
          {points.map((pt, i) => (
            <g key={i}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="5"
                fill="#f97316"
                stroke="#1e293b"
                strokeWidth="2"
              />
              {/* Percentage label above point */}
              <text
                x={pt.x}
                y={pt.y - 12}
                textAnchor="middle"
                className="fill-orange-300 text-[11px] font-medium"
              >
                {pt.data.percentage.toFixed(0)}%
              </text>
            </g>
          ))}

          {/* X-axis labels */}
          {chartData.map((d, i) => (
            <text
              key={i}
              x={padding.left + (i / (chartData.length - 1)) * chartWidth}
              y={height - 8}
              textAnchor="middle"
              className="fill-slate-400 text-[10px]"
            >
              {d.dayRange}
            </text>
          ))}

          {/* Gradient definition */}
          <defs>
            <linearGradient id="churnGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f97316" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#f97316" stopOpacity="0.05" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* X-axis title */}
      <p className="text-slate-500 text-xs text-center mt-2">
        Days After Signup
      </p>

      {/* Insight callout */}
      <div className="mt-6 p-4 bg-red-950/30 border border-red-800/40 rounded-lg">
        <p className="text-red-300 text-sm">
          <span className="font-bold text-red-400">⚠️ Critical Finding:</span>{' '}
          {parseFloat(data.summary.churnedInFirstWeekPct) > 40 ? (
            <>
              Over half of all cancellations happen in the <strong>first 7 days</strong>. 
              Focus onboarding improvements here for maximum impact.
            </>
          ) : (
            <>
              {data.summary.churnedInFirstWeekPct}% of cancellations happen in the first week.
              Monitor this metric to track onboarding effectiveness.
            </>
          )}
        </p>
      </div>

      <p className="text-slate-600 text-xs mt-4 text-center">
        Based on {data.summary.totalCancelled} cancelled subscriptions
      </p>
    </div>
  );
}

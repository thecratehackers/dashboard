"use client";

import { useEffect, useState } from "react";
import { WidgetContainer } from "./WidgetContainer";

interface DailyPoint {
  day: number;
  count: number;
}

export function ChurnCurveCompact() {
  const [daily, setDaily] = useState<DailyPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/analytics/churn")
      .then((r) => r.json())
      .then((data) => {
        setDaily(data.daily || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <WidgetContainer id="churn-curve" title="Churn Timeline">
        <div className="flex items-center justify-center h-full text-[var(--dash-muted)] text-xs">
          Loading...
        </div>
      </WidgetContainer>
    );
  }

  if (daily.length < 2) {
    return (
      <WidgetContainer id="churn-curve" title="Churn Timeline">
        <div className="flex items-center justify-center h-full text-[var(--dash-muted)] text-xs">
          Insufficient data
        </div>
      </WidgetContainer>
    );
  }

  // SVG dimensions
  const W = 1100;
  const H = 120;
  const PAD = { top: 10, right: 20, bottom: 20, left: 40 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const maxDay = Math.max(...daily.map((d) => d.day), 30);
  const maxCount = Math.max(...daily.map((d) => d.count), 1);

  const toX = (day: number) => PAD.left + (day / maxDay) * plotW;
  const toY = (count: number) => PAD.top + (1 - count / maxCount) * plotH;

  // Build path
  const pathPoints = daily.map((d) => `${toX(d.day).toFixed(1)},${toY(d.count).toFixed(1)}`);
  const linePath = `M${pathPoints.join(" L")}`;
  const areaPath = `${linePath} L${toX(daily[daily.length - 1].day).toFixed(1)},${(PAD.top + plotH).toFixed(1)} L${PAD.left},${(PAD.top + plotH).toFixed(1)} Z`;

  // X axis labels
  const xLabels = [0, 7, 14, 30].filter((d) => d <= maxDay);

  return (
    <WidgetContainer id="churn-curve" title="Churn Timeline" badge="Days to Churn">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" preserveAspectRatio="none">
        {/* Grid lines */}
        {[0.25, 0.5, 0.75].map((frac) => (
          <line
            key={frac}
            x1={PAD.left}
            y1={PAD.top + plotH * (1 - frac)}
            x2={W - PAD.right}
            y2={PAD.top + plotH * (1 - frac)}
            stroke="var(--dash-border)"
            strokeWidth={0.5}
          />
        ))}

        {/* Area fill */}
        <path d={areaPath} fill="var(--dash-negative)" opacity={0.1} />

        {/* Line */}
        <path
          d={linePath}
          fill="none"
          stroke="var(--dash-negative)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* X axis labels */}
        {xLabels.map((day) => (
          <text
            key={day}
            x={toX(day)}
            y={H - 2}
            textAnchor="middle"
            fill="var(--dash-muted)"
            fontSize={9}
            fontFamily="var(--font-roboto)"
          >
            {day}d
          </text>
        ))}

        {/* Y axis labels */}
        {[0, Math.round(maxCount / 2), maxCount].map((val, i) => (
          <text
            key={i}
            x={PAD.left - 4}
            y={toY(val) + 3}
            textAnchor="end"
            fill="var(--dash-muted)"
            fontSize={9}
            fontFamily="var(--font-roboto)"
          >
            {val}
          </text>
        ))}
      </svg>
    </WidgetContainer>
  );
}

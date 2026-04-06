"use client";

import { useEffect, useState } from "react";
import { WidgetContainer } from "./WidgetContainer";

interface ChurnBucket {
  label: string;
  count: number;
  percentage: number;
}

export function ChurnVelocityWidget() {
  const [buckets, setBuckets] = useState<ChurnBucket[]>([]);
  const [summary, setSummary] = useState<{
    totalCancelled: number;
    medianDaysToChurn: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/analytics/churn")
      .then((r) => r.json())
      .then((data) => {
        setBuckets(data.buckets || []);
        setSummary(data.summary || null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <WidgetContainer id="churn-velocity" title="Churn Velocity">
        <div className="flex items-center justify-center h-full text-[var(--dash-muted)] text-xs">
          Loading...
        </div>
      </WidgetContainer>
    );
  }

  const maxCount = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <WidgetContainer id="churn-velocity" title="Churn Velocity" badge="30d">
      {summary && (
        <div className="flex gap-4 mb-3">
          <div>
            <span className="widget-label">Total Churned</span>
            <p className="stat-number text-lg text-[var(--dash-negative)]">
              {summary.totalCancelled.toLocaleString()}
            </p>
          </div>
          <div>
            <span className="widget-label">Median Days</span>
            <p className="stat-number text-lg text-[var(--ch-orange)]">
              {summary.medianDaysToChurn}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-end gap-1 h-24">
        {buckets.map((bucket, i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
            <span className="text-[9px] text-[var(--dash-muted)] tabular-nums">
              {bucket.percentage > 0 ? `${bucket.percentage.toFixed(0)}%` : ""}
            </span>
            <div
              className="w-full transition-all duration-300"
              style={{
                height: `${(bucket.count / maxCount) * 100}%`,
                minHeight: bucket.count > 0 ? "2px" : "0",
                backgroundColor:
                  i < 2 ? "var(--dash-negative)" : "var(--ch-orange)",
                opacity: 0.6 + (i / buckets.length) * 0.4,
              }}
            />
            <span className="text-[8px] text-[var(--dash-muted)] leading-none truncate w-full text-center">
              {bucket.label}
            </span>
          </div>
        ))}
      </div>
    </WidgetContainer>
  );
}

import { WidgetContainer } from "./WidgetContainer";

interface FunnelWidgetProps {
  stageDistribution: Record<string, number>;
}

const STAGES = [
  { key: "purchased", label: "Purchased", color: "var(--ch-gold)" },
  { key: "logged_in", label: "Logged In", color: "var(--ch-orange)" },
  { key: "engaged", label: "Engaged", color: "var(--dash-positive)" },
  { key: "churned", label: "Churned", color: "var(--dash-negative)" },
];

export function FunnelWidget({ stageDistribution }: FunnelWidgetProps) {
  const total = Object.values(stageDistribution).reduce((a, b) => a + b, 0) || 1;
  const activeTotal = total - (stageDistribution["churned"] || 0);

  return (
    <WidgetContainer id="funnel" title="Conversion Funnel" badge="All Time">
      {/* Horizontal stacked bar */}
      <div className="flex h-6 w-full mb-3">
        {STAGES.filter((s) => s.key !== "churned").map((stage) => {
          const count = stageDistribution[stage.key] || 0;
          const pct = (count / activeTotal) * 100;
          return (
            <div
              key={stage.key}
              className="h-full relative group"
              style={{
                width: `${pct}%`,
                backgroundColor: stage.color,
                minWidth: count > 0 ? "2px" : "0",
              }}
            >
              <div className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 bg-black text-white text-[10px] px-1.5 py-0.5 whitespace-nowrap z-10 pointer-events-none">
                {stage.label}: {count.toLocaleString()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Stage breakdown rows */}
      <div className="space-y-2">
        {STAGES.map((stage, i) => {
          const count = stageDistribution[stage.key] || 0;
          const pct = ((count / total) * 100).toFixed(1);
          const prev = i > 0 ? stageDistribution[STAGES[i - 1].key] || 0 : 0;
          const dropoff =
            i > 0 && prev > 0
              ? (((prev - count) / prev) * 100).toFixed(0)
              : null;

          return (
            <div key={stage.key} className="flex items-center gap-2">
              <div
                className="w-2 h-2 flex-shrink-0"
                style={{ backgroundColor: stage.color }}
              />
              <span className="text-[11px] text-[var(--dash-label)] w-16 uppercase tracking-wide"
                style={{ fontFamily: "var(--font-rubik)" }}
              >
                {stage.label}
              </span>
              <span className="stat-number text-sm text-[var(--foreground)]">
                {count.toLocaleString()}
              </span>
              <span className="text-[10px] text-[var(--dash-muted)]">
                ({pct}%)
              </span>
              {dropoff && (
                <span className="text-[10px] text-[var(--dash-negative)] ml-auto">
                  -{dropoff}%
                </span>
              )}
            </div>
          );
        })}
      </div>
    </WidgetContainer>
  );
}

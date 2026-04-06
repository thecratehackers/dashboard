import { Sparkline } from "./Sparkline";

interface StatCardProps {
  label: string;
  value: string | number;
  delta?: number; // percentage change
  sparkData?: number[];
  sparkColor?: string;
  valueColor?: string;
  prefix?: string;
  suffix?: string;
}

export function StatCard({
  label,
  value,
  delta,
  sparkData,
  sparkColor = "var(--ch-gold)",
  valueColor,
  prefix = "",
  suffix = "",
}: StatCardProps) {
  const deltaColor =
    delta === undefined
      ? ""
      : delta > 0
        ? "text-[var(--dash-positive)]"
        : delta < 0
          ? "text-[var(--dash-negative)]"
          : "text-[var(--dash-muted)]";

  const deltaArrow =
    delta === undefined ? "" : delta > 0 ? "\u25B2" : delta < 0 ? "\u25BC" : "\u2014";

  return (
    <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] px-3 py-2.5 flex flex-col justify-between h-full">
      <span className="widget-label">{label}</span>
      <div className="flex items-end justify-between gap-2 mt-1">
        <div className="flex items-baseline gap-1.5">
          <span
            className="stat-number text-2xl leading-none"
            style={{ color: valueColor }}
          >
            {prefix}
            {typeof value === "number" ? value.toLocaleString() : value}
            {suffix}
          </span>
          {delta !== undefined && (
            <span className={`text-xs font-medium ${deltaColor}`}>
              {deltaArrow} {Math.abs(delta).toFixed(1)}%
            </span>
          )}
        </div>
        {sparkData && sparkData.length > 1 && (
          <Sparkline data={sparkData} color={sparkColor} width={72} height={22} />
        )}
      </div>
    </div>
  );
}

import { WidgetContainer } from "./WidgetContainer";

interface ChurnBreakdownWidgetProps {
  voluntary: number;
  involuntary: number;
  total: number;
}

export function ChurnBreakdownWidget({
  voluntary,
  involuntary,
  total,
}: ChurnBreakdownWidgetProps) {
  const unknown = total - voluntary - involuntary;
  const volPct = total > 0 ? ((voluntary / total) * 100).toFixed(0) : "0";
  const involPct = total > 0 ? ((involuntary / total) * 100).toFixed(0) : "0";

  return (
    <WidgetContainer id="churn-breakdown" title="Churn Breakdown" badge="All Time">
      <div className="flex gap-4 mb-3">
        <div>
          <span className="widget-label">Total Churned</span>
          <p className="stat-number text-lg text-[var(--dash-negative)]">
            {total.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Stacked bar */}
      <div className="flex h-4 w-full mb-2">
        {voluntary > 0 && (
          <div
            className="h-full"
            style={{
              width: `${volPct}%`,
              backgroundColor: "var(--ch-orange)",
            }}
            title={`Voluntary: ${voluntary}`}
          />
        )}
        {involuntary > 0 && (
          <div
            className="h-full"
            style={{
              width: `${involPct}%`,
              backgroundColor: "var(--dash-negative)",
            }}
            title={`Involuntary: ${involuntary}`}
          />
        )}
        {unknown > 0 && (
          <div
            className="h-full flex-1"
            style={{ backgroundColor: "var(--dash-border-accent)" }}
            title={`Unknown: ${unknown}`}
          />
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span className="text-[11px] flex items-center gap-1">
          <span className="w-2 h-2" style={{ backgroundColor: "var(--ch-orange)" }} />
          <span className="text-[var(--dash-label)]">Voluntary</span>
          <span className="stat-number">{voluntary.toLocaleString()}</span>
          <span className="text-[var(--dash-muted)]">({volPct}%)</span>
        </span>
        <span className="text-[11px] flex items-center gap-1">
          <span className="w-2 h-2" style={{ backgroundColor: "var(--dash-negative)" }} />
          <span className="text-[var(--dash-label)]">Involuntary</span>
          <span className="stat-number">{involuntary.toLocaleString()}</span>
          <span className="text-[var(--dash-muted)]">({involPct}%)</span>
        </span>
        {unknown > 0 && (
          <span className="text-[11px] flex items-center gap-1">
            <span className="w-2 h-2" style={{ backgroundColor: "var(--dash-border-accent)" }} />
            <span className="text-[var(--dash-label)]">Unclassified</span>
            <span className="stat-number">{unknown.toLocaleString()}</span>
          </span>
        )}
      </div>

      <p className="text-[10px] text-[var(--dash-muted)] mt-2">
        Involuntary = failed payment auto-cancel. Import transaction CSV to classify.
      </p>
    </WidgetContainer>
  );
}
